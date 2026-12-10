// T06 → T07 이관 스크립트 검증. 실제 학생 데이터가 아니라 테스트 DB 에서 만든 합성 기록을 T06 형식으로 내보내 사용한다.
import { beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import * as plansRoute from "@/app/api/plans/route";
import * as planRoute from "@/app/api/plans/[id]/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as logsRoute from "@/app/api/logs/route";
import * as completeRoute from "@/app/api/tasks/[id]/complete/route";
import * as reviewsRoute from "@/app/api/reviews/route";
import { exportAll } from "@/server/export";
import { deleteAccount } from "@/server/account";
// @ts-ignore — plain ESM script
import { importExport, rollbackImport } from "../../scripts/import-t06.mjs";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

let t06: any;
let Y: TestUser;
let Z: TestUser;
const client = () => new pg.Client({ connectionString: process.env.DATABASE_URL });

beforeEach(async () => {
  await truncateAll();
  // 원본 계정 X 에 기록을 만들고 T06 형식(schemaVersion 2.x, 관찰 자료 없음)으로 내보낸 뒤 X 를 삭제
  const X = await signUp("x");
  setActor(X);
  const plan = (await call(plansRoute.POST, { body: basePlan })).json.id;
  await call(planRoute.PATCH, { method: "PATCH", params: { id: plan }, body: { expectedRevision: 1, title: "수정된 계획" } });
  const task = (await call(tasksRoute.POST, { body: { planId: plan, title: "이관 할 일", priority: "high", estimatedMinutes: 40, tags: ["태그1"] } })).json.id;
  await call(logsRoute.POST, { body: { taskId: task, startedAt: "2026-12-02T00:00:00Z", endedAt: "2026-12-02T00:50:00Z" } });
  await call(completeRoute.POST, { params: { id: task }, headers: { "idempotency-key": "import-key-1" }, body: { expectedCycle: 0 } });
  await call(reviewsRoute.POST, { body: { planId: plan, wentWell: "잘됨", difficulties: "어려움", improvement: "개선" } });
  const ex = await exportAll(X.id);
  t06 = { ...ex, schemaVersion: "2.0.0", data: { ...ex.data } };
  for (const k of ["observation_runs", "daily_observations", "observation_rule_changes"]) delete t06.data[k];
  await deleteAccount(X.id, { password: X.password, confirmText: "계정 삭제" });
  expect(await count("plans")).toBe(0);
  Y = await signUp("y");
  Z = await signUp("z");
});

describe("T06 이관 스크립트", () => {
  it("dry-run 은 넣어 보고 검증한 뒤 아무것도 남기지 않는다", async () => {
    const c = client();
    await c.connect();
    const r = await importExport(c, t06, Y.email);
    await c.end();
    expect(r).toMatchObject({ mode: "dry-run", committed: false });
    expect(r.inserted).toMatchObject({ plans: 1, plan_revisions: 2, tasks: 1, tags: 1, task_tags: 1, execution_logs: 1, task_completions: 1, reviews: 1 });
    expect(await count("plans")).toBe(0);
  });

  it("apply: id·값을 보존해 본인 계정 소유로만 들어가고, 다른 사용자는 볼 수 없으며, rollback 으로 되돌릴 수 있다", async () => {
    const c = client();
    await c.connect();
    await importExport(c, t06, Y.email, { apply: true });
    const planId = t06.data.plans[0].id;
    expect(await count("plans", `id = '${planId}' and user_id = '${Y.id}'`)).toBe(1);
    expect(await count("plan_revisions", `plan_id = '${planId}'`)).toBe(2);
    setActor(Y);
    const mine = await call(planRoute.GET, { params: { id: planId } });
    expect(mine.status).toBe(200);
    expect(mine.json.plan.title).toBe("수정된 계획");
    expect(mine.json.revisions[0].title).toBe(basePlan.title);
    setActor(Z);
    expect((await call(planRoute.GET, { params: { id: planId } })).status).toBe(404);
    // 두 번 실행 / 다른 계정으로 다시 가져가기 시도 → 중단, 변경 없음
    await expect(importExport(c, t06, Y.email, { apply: true })).rejects.toThrow(/이미/);
    await expect(importExport(c, t06, Z.email, { apply: true })).rejects.toThrow(/이미 DB 에 있어/);
    expect(await count("plans", `user_id = '${Z.id}'`)).toBe(0);
    const rb = await rollbackImport(c, t06, Y.email);
    await c.end();
    expect(rb.removed).toMatchObject({ plans: 1, plan_revisions: 2, task_completions: 1 });
    for (const t of ["plans", "plan_revisions", "tasks", "tags", "task_tags", "execution_logs", "task_completions", "reviews"]) expect(await count(t), t).toBe(0);
    expect(await count("users", `id = '${Y.id}'`)).toBe(1);
  });

  it("가입하지 않은 이메일이나 T06 형식이 아닌 파일은 거절", async () => {
    const c = client();
    await c.connect();
    await expect(importExport(c, t06, "nobody@example.test")).rejects.toThrow(/계정/);
    await expect(importExport(c, { ...t06, schemaVersion: "3.0.0" }, Y.email)).rejects.toThrow(/2\.x/);
    await c.end();
  });
});
