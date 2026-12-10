// CARD 1 (C04~C08): 계획 기간·우선순위·성공 기준·예상 시간 저장, 수정 전 원본 보존
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as plansRoute from "@/app/api/plans/route";
import * as planRoute from "@/app/api/plans/[id]/route";
import * as revRoute from "@/app/api/plans/[id]/revisions/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as taskRoute from "@/app/api/tasks/[id]/route";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

let me: TestUser;
beforeEach(async () => {
  await truncateAll();
  me = await signUp("me");
  setActor(me);
});

describe("plans", () => {
  it("C04~C07: 기간·우선순위·성공 기준·예상 시간을 서버 DB에 저장하고 revision 1 을 남긴다", async () => {
    const r = await call(plansRoute.POST, { body: basePlan });
    expect(r.status).toBe(201);
    const id = r.json.id;
    const { rows } = await getPool().query("select * from plans where id = $1", [id]);
    expect(rows[0]).toMatchObject({
      start_date: "2026-12-01",
      end_date: "2026-12-31",
      priority: "high",
      success_criteria: "기준",
      estimated_minutes: 600,
      current_revision: 1,
    });
    const revs = await getPool().query("select * from plan_revisions where plan_id = $1", [id]);
    expect(revs.rowCount).toBe(1);
    expect(revs.rows[0]).toMatchObject({ revision: 1, title: "테스트 계획", estimated_minutes: 600 });
  });

  it("C08: 서로 다른 수정 2회 후에도 최초 계획(revision 1)은 그대로이고 plan_id 는 유지된다", async () => {
    const id = (await call(plansRoute.POST, { body: basePlan })).json.id;
    const u1 = await call(planRoute.PATCH, { method: "PATCH", params: { id }, body: { expectedRevision: 1, estimatedMinutes: 900, changeNote: "범위 확대" } });
    expect(u1.status).toBe(200);
    expect(u1.json.changedFields).toEqual(["estimatedMinutes"]);
    const u2 = await call(planRoute.PATCH, { method: "PATCH", params: { id }, body: { expectedRevision: 2, title: "바뀐 제목", endDate: "2027-01-15", priority: "low" } });
    expect(u2.status).toBe(200);
    expect(u2.json.plan.id).toBe(id);

    const revs = (await call(revRoute.GET, { params: { id } })).json.items;
    expect(revs.map((r: any) => r.revision)).toEqual([1, 2, 3]);
    expect(revs[0]).toMatchObject({ title: "테스트 계획", estimatedMinutes: 600, endDate: "2026-12-31", priority: "high", changedFields: [] });
    expect(revs[1]).toMatchObject({ estimatedMinutes: 900, changedFields: ["estimatedMinutes"], changeNote: "범위 확대" });
    expect(revs[2].changedFields.sort()).toEqual(["endDate", "priority", "title"]);
    const detail = (await call(planRoute.GET, { params: { id } })).json;
    expect(detail.plan).toMatchObject({ title: "바뀐 제목", currentRevision: 3, estimatedMinutes: 900 });
    expect(await count("plans")).toBe(1);
  });

  it("C08: plan_revisions 는 DB 트리거로 수정·삭제가 차단된다", async () => {
    const id = (await call(plansRoute.POST, { body: basePlan })).json.id;
    await expect(getPool().query("update plan_revisions set title = 'x' where plan_id = $1", [id])).rejects.toThrow(/append-only/);
    await expect(getPool().query("delete from plan_revisions where plan_id = $1", [id])).rejects.toThrow(/append-only/);
  });

  it("오래된 revision 으로 수정하면 409 이고 이력이 추가되지 않는다", async () => {
    const id = (await call(plansRoute.POST, { body: basePlan })).json.id;
    await call(planRoute.PATCH, { method: "PATCH", params: { id }, body: { expectedRevision: 1, title: "A" } });
    const stale = await call(planRoute.PATCH, { method: "PATCH", params: { id }, body: { expectedRevision: 1, title: "B" } });
    expect(stale.status).toBe(409);
    expect(stale.json.error.code).toBe("STALE_REVISION");
    expect(await count("plan_revisions")).toBe(2);
  });

  it("동시에 같은 revision 으로 수정하면 하나만 성공한다(트랜잭션 + 행 잠금)", async () => {
    const id = (await call(plansRoute.POST, { body: basePlan })).json.id;
    const rs = await Promise.all(
      ["A", "B", "C", "D"].map((t) => call(planRoute.PATCH, { method: "PATCH", params: { id }, body: { expectedRevision: 1, title: t } })),
    );
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await count("plan_revisions")).toBe(2);
  });

  it("검증: 종료일 < 시작일, 음수 예상 시간, 알 수 없는 필드, 잘못된 ID 를 거부한다", async () => {
    expect((await call(plansRoute.POST, { body: { ...basePlan, endDate: "2026-11-01" } })).status).toBe(400);
    expect((await call(plansRoute.POST, { body: { ...basePlan, estimatedMinutes: -1 } })).status).toBe(400);
    expect((await call(plansRoute.POST, { body: { ...basePlan, hacker: 1 } })).status).toBe(400);
    expect((await call(plansRoute.POST, { body: { ...basePlan, startDate: "2026-02-30" } })).status).toBe(400);
    expect((await call(planRoute.GET, { params: { id: "not-a-uuid" } })).status).toBe(400);
    expect((await call(planRoute.GET, { params: { id: "00000000-0000-4000-8000-000000000000" } })).status).toBe(404);
    expect(await count("plans")).toBe(0);
  });

  it("계획 목록의 할 일 수·완료 수는 해당 계획의 삭제되지 않은 할 일만 센다", async () => {
    const a = (await call(plansRoute.POST, { body: basePlan })).json.id;
    const b = (await call(plansRoute.POST, { body: { ...basePlan, title: "B" } })).json.id;
    for (const t of ["1", "2", "3"]) await call(tasksRoute.POST, { body: { planId: a, title: t, priority: "low", estimatedMinutes: 1 } });
    const del = (await call(tasksRoute.POST, { body: { planId: a, title: "삭제", priority: "low", estimatedMinutes: 1 } })).json.id;
    await call(taskRoute.DELETE, { method: "DELETE", params: { id: del } });
    const list = (await call(plansRoute.GET)).json.items;
    expect(list.find((p: any) => p.id === a)).toMatchObject({ taskCount: 3, doneCount: 0 });
    expect(list.find((p: any) => p.id === b)).toMatchObject({ taskCount: 0 });
  });
});
