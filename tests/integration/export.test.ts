// CARD 5 (C36·C34): 전체 데이터 단일 JSON 내보내기, 서버 DB 저장 확인
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as plansRoute from "@/app/api/plans/route";
import * as planRoute from "@/app/api/plans/[id]/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as taskRoute from "@/app/api/tasks/[id]/route";
import * as logsRoute from "@/app/api/logs/route";
import * as completeRoute from "@/app/api/tasks/[id]/complete/route";
import * as reviewsRoute from "@/app/api/reviews/route";
import * as exportRoute from "@/app/api/export/route";
import * as healthRoute from "@/app/api/health/route";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, truncateAll } from "../support/db";

let me: TestUser;
beforeEach(async () => {
  await truncateAll();
  me = await signUp("me");
  setActor(me);
});

describe("export", () => {
  it("C36: 모든 테이블을 하나의 파싱 가능한 JSON 으로 내보내고 DB 행과 일치한다", async () => {
    const planId = (await call(plansRoute.POST, { body: basePlan })).json.id;
    await call(planRoute.PATCH, { method: "PATCH", params: { id: planId }, body: { expectedRevision: 1, title: "수정" } });
    const t1 = (await call(tasksRoute.POST, { body: { planId, title: "A", priority: "low", estimatedMinutes: 10, tags: ["x"] } })).json.id;
    const t2 = (await call(tasksRoute.POST, { body: { planId, title: "B", priority: "low", estimatedMinutes: 10 } })).json.id;
    await call(logsRoute.POST, { body: { taskId: t1, startedAt: "2026-12-08T00:00:00Z", endedAt: "2026-12-08T00:10:00Z" } });
    await call(completeRoute.POST, { params: { id: t1 }, headers: { "idempotency-key": "export-key-1" }, body: { expectedCycle: 0 } });
    await call(taskRoute.DELETE, { method: "DELETE", params: { id: t2 } });
    const rv = (await call(reviewsRoute.POST, { body: { planId, wentWell: "a", difficulties: "b", improvement: "c" } })).json.id;
    await call(plansRoute.POST, { body: { ...basePlan, title: "다음", fromReviewId: rv } });

    const r = await call(exportRoute.GET);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="pace-export-\d{4}-\d{2}-\d{2}\.json"/);
    const data = JSON.parse(r.text);
    expect(data.schemaVersion).toBe("3.0.0");
    expect(data.timezone.display).toBe("Asia/Seoul");
    for (const [table, key] of [
      ["plans", "plans"],
      ["plan_revisions", "plan_revisions"],
      ["tasks", "tasks"],
      ["execution_logs", "execution_logs"],
      ["task_completions", "task_completions"],
      ["reviews", "reviews"],
      ["tags", "tags"],
      ["task_tags", "task_tags"],
    ]) {
      const { rows } = await getPool().query(`select id from ${table === "task_tags" ? "(select task_id as id from task_tags) x" : table}`);
      expect(data.data[key].length, table).toBe(rows.length);
    }
    expect(data.data.plan_revisions.filter((r: any) => r.is_original)).toHaveLength(2);
    expect(data.data.tasks.find((t: any) => t.id === t2).is_deleted).toBe(true);
    expect(data.data.reviews[0].next_plan_id).toBe(data.data.plans.find((p: any) => p.title === "다음").id);
    const text = r.text;
    const url = process.env.DATABASE_URL!;
    expect(text).not.toContain(url);
    expect(text).not.toContain(new URL(url).password);
    expect(text).not.toMatch(/DATABASE_URL|postgres:\/\//);
  });

  it("C34: health API 가 실제 서버 DB 연결을 확인한다", async () => {
    const r = await call(healthRoute.GET);
    expect(r.json).toMatchObject({ ok: true, db: "connected" });
  });
});

describe("security", () => {
  it("C57: 스크립트 문자열은 변형 없이 데이터로 저장·반환된다(렌더링 검증은 E2E)", async () => {
    const xss = `<script>window.__xss=1</script><img src=x onerror="window.__xss=2">`;
    const planId = (await call(plansRoute.POST, { body: { ...basePlan, title: xss } })).json.id;
    const r = await call(planRoute.GET, { params: { id: planId } });
    expect(r.json.plan.title).toBe(xss);
  });

  it("오류 응답에 SQL·스택·접속 정보가 없다", async () => {
    const r = await call(tasksRoute.POST, { body: { planId: "00000000-0000-4000-8000-000000000000", title: "x", priority: "low", estimatedMinutes: 1 } });
    expect(r.text).not.toMatch(/select|insert|stack|postgres|at \w+ \(/i);
    const big = await call(plansRoute.POST, { body: { ...basePlan, description: "x".repeat(40000) } });
    expect(big.status).toBe(413);
    const ok = await call(exportRoute.GET);
    expect(ok.status).toBe(200);
  });
});
