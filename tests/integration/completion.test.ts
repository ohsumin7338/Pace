// CARD 3 (C21·C22): 중복 완료 방지 — 실제 PostgreSQL + 실제 Route Handler 동시 호출
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as plansRoute from "@/app/api/plans/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as completeRoute from "@/app/api/tasks/[id]/complete/route";
import * as uncompleteRoute from "@/app/api/tasks/[id]/uncomplete/route";
import { getStats } from "@/server/stats";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

let planId: string;
let taskId: string;
const complete = (key: string, expectedCycle: number, extra: Record<string, unknown> = {}) =>
  call(completeRoute.POST, { params: { id: taskId }, headers: { "idempotency-key": key }, body: { expectedCycle, ...extra } });
const uncomplete = (key: string, expectedCycle: number) =>
  call(uncompleteRoute.POST, { params: { id: taskId }, headers: { "idempotency-key": key }, body: { expectedCycle } });
const completedCount = async () => (await getStats(me.id, { planId })).metrics.completedCount;

let me: TestUser;
beforeEach(async () => {
  await truncateAll();
  me = await signUp("me");
  setActor(me);
  planId = (await call(plansRoute.POST, { body: basePlan })).json.id;
  taskId = (await call(tasksRoute.POST, { body: { planId, title: "중복 완료 대상", priority: "high", estimatedMinutes: 30 } })).json.id;
});

describe("duplicate completion", () => {
  it("C21: 같은 Idempotency-Key 동시 요청 10건 → 완료 기록 1건, 나머지는 같은 결과 재생", async () => {
    const before = await completedCount();
    const rs = await Promise.all(Array.from({ length: 10 }, () => complete("same-key-0001", 0)));
    expect(rs.every((r) => r.status === 201)).toBe(true);
    expect(rs.filter((r) => r.json.replayed === false)).toHaveLength(1);
    expect(new Set(rs.map((r) => r.json.completion.id)).size).toBe(1);
    expect(await count("task_completions", `task_id = '${taskId}'`)).toBe(1);
    expect(await count("task_completions", `task_id = '${taskId}' and revoked_at is null`)).toBe(1);
    expect(await completedCount()).toBe(before + 1);
  });

  it("C21: 서로 다른 Idempotency-Key 동시 요청 10건 → 활성 완료 1건, 완료 수 +1", async () => {
    const before = await completedCount();
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => complete(`diff-key-${i.toString().padStart(4, "0")}`, 0)));
    expect(rs.filter((r) => r.json.outcome === "completed")).toHaveLength(1);
    expect(rs.filter((r) => r.json.outcome === "already_completed")).toHaveLength(9);
    expect(rs.every((r) => r.status === 201 || r.status === 200)).toBe(true);
    expect(await count("task_completions", `task_id = '${taskId}'`)).toBe(1);
    const { rows } = await getPool().query("select status, completion_cycle from tasks where id = $1", [taskId]);
    expect(rows[0]).toEqual({ status: "done", completion_cycle: 1 });
    expect(await completedCount()).toBe(before + 1);
  });

  it("C22: 순차 재시도(네트워크 재전송)도 같은 결과를 반환하고 기록을 늘리지 않는다", async () => {
    const a = await complete("retry-key-0001", 0);
    const b = await complete("retry-key-0001", 0);
    expect(b.json.replayed).toBe(true);
    expect(b.headers.get("idempotent-replayed")).toBe("true");
    expect(b.json.completion.id).toBe(a.json.completion.id);
    expect(await count("task_completions")).toBe(1);
  });

  it("같은 키로 다른 내용을 보내면 422", async () => {
    await complete("reuse-key-0001", 0);
    const r = await call(completeRoute.POST, {
      params: { id: taskId },
      headers: { "idempotency-key": "reuse-key-0001" },
      body: { expectedCycle: 0, executionLog: { startedAt: "2026-12-08T01:00:00Z", endedAt: "2026-12-08T02:00:00Z" } },
    });
    expect(r.status).toBe(422);
  });

  it("완료 취소 → 다시 완료는 새 완료 주기(cycle 2)이며, 취소 전 늦게 도착한 요청은 다시 완료시키지 못한다", async () => {
    await complete("cycle1-key-0001", 0);
    expect(await completedCount()).toBe(1);
    expect((await uncomplete("undo-key-0001", 1)).json.task.status).toBe("in_progress");
    expect(await completedCount()).toBe(0);

    // 지연 도착: 이전 주기(expectedCycle 0)의 다른 키 요청 → 409, 상태 변화 없음
    const late = await complete("late-key-0001", 0);
    expect(late.status).toBe(409);
    expect(late.json.error.code).toBe("STALE_CYCLE");
    // 지연 도착: 이전 주기 같은 키 재전송 → 저장된 과거 결과만 재생, 상태 변화 없음
    const lateSame = await complete("cycle1-key-0001", 0);
    expect(lateSame.json.replayed).toBe(true);
    const { rows } = await getPool().query("select status from tasks where id = $1", [taskId]);
    expect(rows[0].status).toBe("in_progress");
    expect(await completedCount()).toBe(0);

    const again = await complete("cycle2-key-0001", 1);
    expect(again.status).toBe(201);
    expect(again.json.completion.cycle).toBe(2);
    expect(await completedCount()).toBe(1);
    expect(await count("task_completions")).toBe(2);
    expect(await count("task_completions", "revoked_at is null")).toBe(1);
  });

  it("완료 취소 중복·동시 요청도 한 번만 취소된다", async () => {
    await complete("c-key-00001", 0);
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => uncomplete(`u-key-0000${i}`, 1)));
    expect(rs.filter((r) => r.json.outcome === "uncompleted")).toHaveLength(1);
    expect(rs.filter((r) => r.json.outcome === "already_uncompleted")).toHaveLength(5);
    expect(await count("task_completions", "revoked_at is not null")).toBe(1);
  });

  it("완료와 함께 제출한 실행 기록은 같은 트랜잭션에 저장되고, 실패하면 함께 롤백된다", async () => {
    const ok = await complete("with-log-0001", 0, {
      executionLog: { startedAt: "2026-12-08T01:00:00Z", endedAt: "2026-12-08T01:45:00Z", blockerReason: "자료 부족" },
    });
    expect(ok.status).toBe(201);
    expect(ok.json.executionLog.actualMinutes).toBe(45);
    expect(ok.json.completion.executionLogId).toBe(ok.json.executionLog.id);

    await uncomplete("with-log-undo1", 1);
    const bad = await complete("with-log-0002", 1, {
      executionLog: { startedAt: "2026-12-08T03:00:00Z", endedAt: "2026-12-08T02:00:00Z" },
    });
    expect(bad.status).toBe(400);
    expect(await count("execution_logs")).toBe(1);
    expect(await count("task_completions")).toBe(1);
  });

  it("DB 제약: 활성 완료 기록 2건이나 상태 불일치는 DB 가 거부한다", async () => {
    await complete("db-key-00001", 0);
    await expect(getPool().query("insert into task_completions (task_id, cycle) values ($1, 2)", [taskId])).rejects.toThrow();
    await expect(getPool().query("update tasks set status = 'in_progress', completed_at = null where id = $1", [taskId])).rejects.toThrow(
      /active completion/,
    );
    await expect(getPool().query("delete from task_completions where task_id = $1", [taskId])).rejects.toThrow(/append-only/);
  });

  it("Idempotency-Key 가 없거나 형식이 잘못되면 400", async () => {
    expect((await call(completeRoute.POST, { params: { id: taskId }, body: { expectedCycle: 0 } })).status).toBe(400);
    expect((await complete("bad key!", 0)).status).toBe(400);
    expect(await count("task_completions")).toBe(0);
  });
});
