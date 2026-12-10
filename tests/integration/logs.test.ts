// CARD 3 (C23~C27): 실행 시작·종료 시각, 실제 소요 시간, 막힘 사유, 원래 계획 값 유지
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as plansRoute from "@/app/api/plans/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as logsRoute from "@/app/api/logs/route";
import * as logRoute from "@/app/api/logs/[id]/route";
import * as stopRoute from "@/app/api/logs/[id]/stop/route";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

let planId: string;
let taskId: string;
let me: TestUser;
beforeEach(async () => {
  await truncateAll();
  me = await signUp("me");
  setActor(me);
  planId = (await call(plansRoute.POST, { body: basePlan })).json.id;
  taskId = (await call(tasksRoute.POST, { body: { planId, title: "실행 대상", priority: "high", estimatedMinutes: 30 } })).json.id;
});

describe("execution logs", () => {
  it("C23~C26: 시작·종료 시각, 서버 계산 실제 시간, 막힘 사유를 저장한다", async () => {
    const r = await call(logsRoute.POST, {
      body: {
        taskId,
        startedAt: "2026-12-09T09:00:00+09:00",
        endedAt: "2026-12-09T10:20:59+09:00",
        breakMinutes: 10,
        blockerReason: "  API 문서 부족  ",
        memo: "첫 실행",
      },
    });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({
      startedAt: "2026-12-09T00:00:00.000Z",
      endedAt: "2026-12-09T01:20:59.000Z",
      breakMinutes: 10,
      actualMinutes: 70, // floor(80.98) - 10
      blockerReason: "API 문서 부족",
    });
    const { rows } = await getPool().query("select actual_minutes, blocker_reason from execution_logs where id = $1", [r.json.id]);
    expect(rows[0]).toEqual({ actual_minutes: 70, blocker_reason: "API 문서 부족" });
  });

  it("C27: 실행 기록 저장은 계획·할 일의 예상 시간과 최초 계획을 바꾸지 않는다", async () => {
    const before = await getPool().query(
      "select p.estimated_minutes pe, p.current_revision pr, t.estimated_minutes te from plans p join tasks t on t.plan_id = p.id where t.id = $1",
      [taskId],
    );
    await call(logsRoute.POST, { body: { taskId, startedAt: "2026-12-09T00:00:00Z", endedAt: "2026-12-09T03:00:00Z" } });
    const after = await getPool().query(
      "select p.estimated_minutes pe, p.current_revision pr, t.estimated_minutes te from plans p join tasks t on t.plan_id = p.id where t.id = $1",
      [taskId],
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
    expect(await count("plan_revisions")).toBe(1);
  });

  it("종료가 시작보다 빠르거나 같으면, 휴식이 전체보다 길면, 24시간 초과면 거부한다 (API·DB 양쪽)", async () => {
    const bad = [
      { startedAt: "2026-12-09T10:00:00Z", endedAt: "2026-12-09T09:00:00Z" },
      { startedAt: "2026-12-09T10:00:00Z", endedAt: "2026-12-09T10:00:00Z" },
      { startedAt: "2026-12-09T10:00:00Z", endedAt: "2026-12-09T10:30:00Z", breakMinutes: 31 },
      { startedAt: "2026-12-09T00:00:00Z", endedAt: "2026-12-10T00:00:01Z" },
      { startedAt: "2026-12-09 10:00", endedAt: null },
    ];
    for (const b of bad) expect((await call(logsRoute.POST, { body: { taskId, ...b } })).status).toBe(400);
    await expect(
      getPool().query("insert into execution_logs (task_id, started_at, ended_at) values ($1, now(), now() - interval '1 minute')", [taskId]),
    ).rejects.toThrow();
    expect(await count("execution_logs")).toBe(0);
  });

  it("하나의 할 일에 여러 실행 기록을 저장하고, 타이머 시작 시각은 서버에 남는다", async () => {
    await call(logsRoute.POST, { body: { taskId, startedAt: "2026-12-08T00:00:00Z", endedAt: "2026-12-08T00:30:00Z" } });
    const timer = await call(logsRoute.POST, { body: { taskId, startedAt: new Date(Date.now() - 5 * 60000).toISOString() } });
    expect(timer.status).toBe(201);
    expect(timer.json.endedAt).toBeNull();
    expect(timer.json.actualMinutes).toBeNull();
    // 같은 할 일에 두 번째 타이머는 거부
    expect((await call(logsRoute.POST, { body: { taskId, startedAt: new Date().toISOString() } })).status).toBe(409);
    const stopped = await call(stopRoute.POST, { params: { id: timer.json.id }, body: { memo: "타이머 종료" } });
    expect(stopped.status).toBe(200);
    expect(stopped.json.actualMinutes).toBeGreaterThanOrEqual(4);
    const list = await call(logsRoute.GET, { path: `/api/logs?taskId=${taskId}` });
    expect(list.json.items).toHaveLength(2);
  });

  it("실행 기록 수정은 서버에서 다시 검증·계산되고, 삭제는 soft delete 이다", async () => {
    const l = (await call(logsRoute.POST, { body: { taskId, startedAt: "2026-12-08T00:00:00Z", endedAt: "2026-12-08T00:30:00Z" } })).json;
    const u = await call(logRoute.PATCH, { method: "PATCH", params: { id: l.id }, body: { endedAt: "2026-12-08T01:00:00Z" } });
    expect(u.json.actualMinutes).toBe(60);
    expect((await call(logRoute.PATCH, { method: "PATCH", params: { id: l.id }, body: { endedAt: "2026-12-07T01:00:00Z" } })).status).toBe(400);
    expect((await call(logRoute.DELETE, { method: "DELETE", params: { id: l.id } })).status).toBe(200);
    expect(await count("execution_logs", "deleted_at is not null")).toBe(1);
  });

  it("같은 할 일에 같은 시작·종료 시각의 기록을 다시 저장하면 409 DUPLICATE_LOG, 1건만 남는다", async () => {
    const body = { taskId, startedAt: "2026-12-10T13:30:00+09:00", endedAt: "2026-12-10T14:30:00+09:00", breakMinutes: 0, blockerReason: null, memo: "" };
    expect((await call(logsRoute.POST, { body })).status).toBe(201);
    const again = await call(logsRoute.POST, { body });
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe("DUPLICATE_LOG");
    expect(await count("execution_logs")).toBe(1);
    // 시각이 다르면 저장된다
    expect((await call(logsRoute.POST, { body: { ...body, endedAt: "2026-12-10T14:31:00+09:00" } })).status).toBe(201);
  });
});
