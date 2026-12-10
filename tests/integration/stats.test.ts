// CARD 4 (C28~C33, C83): 회고 집계·근거 추적·다음 계획 반영
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as plansRoute from "@/app/api/plans/route";
import * as planRoute from "@/app/api/plans/[id]/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as taskRoute from "@/app/api/tasks/[id]/route";
import * as completeRoute from "@/app/api/tasks/[id]/complete/route";
import * as logsRoute from "@/app/api/logs/route";
import * as reviewsRoute from "@/app/api/reviews/route";
import * as reviewRoute from "@/app/api/reviews/[id]/route";
import { getEvidence, getStats } from "@/server/stats";
import { METRICS } from "@/lib/validation";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, truncateAll } from "../support/db";

const TODAY = "2026-12-09";
let planId: string;
let other: string;
const ids: Record<string, string> = {};

async function task(key: string, over: Record<string, unknown>) {
  const r = await call(tasksRoute.POST, { body: { planId, title: key, priority: "medium", estimatedMinutes: 30, ...over } });
  ids[key] = r.json.id;
  return r.json.id as string;
}
const log = (taskId: string, start: string, end: string | null, extra: Record<string, unknown> = {}) =>
  call(logsRoute.POST, { body: { taskId, startedAt: start, endedAt: end, ...extra } });

let me: TestUser;
beforeEach(async () => {
  await truncateAll();
  me = await signUp("me");
  setActor(me);
  planId = (await call(plansRoute.POST, { body: basePlan })).json.id;
  other = (await call(plansRoute.POST, { body: { ...basePlan, title: "다른 계획" } })).json.id;
  await task("today", { dueDate: TODAY, estimatedMinutes: 60 }); // 오늘 마감 → 지연 아님
  await task("yesterday", { dueDate: "2026-12-08", estimatedMinutes: 40 }); // 지연
  await task("doneLate", { dueDate: "2026-12-01", estimatedMinutes: 20 }); // 과거 마감이지만 완료 → 지연 아님
  await task("noDue", { dueDate: null, estimatedMinutes: 15 });
  await task("deleted", { dueDate: "2026-12-02", estimatedMinutes: 100 }); // 삭제 → 제외
  await call(tasksRoute.POST, { body: { planId: other, title: "다른 계획 할 일", priority: "low", estimatedMinutes: 999, dueDate: "2026-12-01" } });

  await call(completeRoute.POST, { params: { id: ids.doneLate }, headers: { "idempotency-key": "stats-done-1" }, body: { expectedCycle: 0 } });
  // today: 실행 2건, 막힘 2건(같은 할 일) → 막힘 수 1
  await log(ids.today, "2026-12-08T00:00:00Z", "2026-12-08T00:50:00Z", { blockerReason: "환경 설정 오류" });
  await log(ids.today, "2026-12-09T00:00:00Z", "2026-12-09T00:25:00Z", { blockerReason: "자료 부족" });
  // yesterday: 실행 1건, 막힘 없음
  await log(ids.yesterday, "2026-12-08T05:00:00Z", "2026-12-08T05:30:00Z");
  // 삭제될 할 일의 실행 기록 + 막힘 → 제외되어야 함
  await log(ids.deleted, "2026-12-08T06:00:00Z", "2026-12-08T08:00:00Z", { blockerReason: "삭제 대상" });
  await call(taskRoute.DELETE, { method: "DELETE", params: { id: ids.deleted } });
});

describe("aggregation rules", () => {
  it("C28~C32: 계획 수·완료 수·지연 수·막힘 수·예상/실제/차이를 규칙대로 계산한다", async () => {
    const s = await getStats(me.id, { planId }, { today: TODAY });
    expect(s.metrics).toEqual({
      plannedCount: 4, // 삭제 제외
      completedCount: 1,
      delayedCount: 1, // yesterday 만
      blockedCount: 1, // today 의 막힘 2건 → 1
      completionRate: 25,
      estimatedMinutes: 60 + 40 + 20 + 15,
      actualMinutes: 50 + 25 + 30,
      diffMinutes: 105 - 135,
    });
    expect(s.trend).toEqual([
      { date: "2026-12-08", minutes: 80 },
      { date: "2026-12-09", minutes: 25 },
    ]);
  });

  it("집계는 독립적인 SQL 집계와 일치한다", async () => {
    const s = await getStats(me.id, { planId }, { today: TODAY });
    const { rows } = await getPool().query(
      `select
        count(*)::int planned,
        count(*) filter (where status = 'done')::int completed,
        count(*) filter (where status <> 'done' and due_date < $2::date)::int delayed,
        count(*) filter (where exists (select 1 from execution_logs l where l.task_id = t.id and l.deleted_at is null and l.blocker_reason is not null))::int blocked,
        coalesce(sum(estimated_minutes),0)::int est,
        (select coalesce(sum(actual_minutes),0)::int from execution_logs l join tasks t2 on t2.id = l.task_id
          where t2.plan_id = $1 and t2.deleted_at is null and l.deleted_at is null and l.ended_at is not null) act
       from tasks t where plan_id = $1 and deleted_at is null`,
      [planId, TODAY],
    );
    const r = rows[0];
    expect([s.metrics.plannedCount, s.metrics.completedCount, s.metrics.delayedCount, s.metrics.blockedCount, s.metrics.estimatedMinutes, s.metrics.actualMinutes]).toEqual([
      r.planned, r.completed, r.delayed, r.blocked, r.est, r.act,
    ]);
  });

  it("C32: 대상 데이터가 없으면 모든 값이 0 이고 NaN 이 없다", async () => {
    const empty = (await call(plansRoute.POST, { body: { ...basePlan, title: "빈 계획" } })).json.id;
    const s = await getStats(me.id, { planId: empty }, { today: TODAY });
    expect(s.metrics).toEqual({
      plannedCount: 0, completedCount: 0, delayedCount: 0, blockedCount: 0, completionRate: 0, estimatedMinutes: 0, actualMinutes: 0, diffMinutes: 0,
    });
    expect(JSON.stringify(s)).not.toMatch(/NaN|null,"completionRate"/);
  });

  it("기간 조회는 마감일 기준으로 대상 할 일을 좁히고 범위를 표시한다", async () => {
    const s = await getStats(me.id, { planId, from: "2026-12-08", to: "2026-12-09" }, { today: TODAY });
    expect(s.metrics.plannedCount).toBe(2);
    expect(s.scope.conditions.join(" ")).toContain("마감일 기준 기간");
  });

  it("C83: 모든 지표의 근거 기록 합계가 표시된 집계 값과 정확히 일치하고, 해당 기록만 포함한다", async () => {
    for (const m of METRICS) {
      const e = await getEvidence(me.id, m, { planId }, { today: TODAY });
      expect(e.matches, m).toBe(true);
      expect(e.evidenceTotal, m).toBe(e.metricValue);
    }
    const delayed = await getEvidence(me.id, "delayed", { planId }, { today: TODAY });
    expect(delayed.tasks.map((t) => t.title)).toEqual(["yesterday"]);
    const completed = await getEvidence(me.id, "completed", { planId }, { today: TODAY });
    expect(completed.tasks.map((t) => t.title)).toEqual(["doneLate"]);
    const blocked = await getEvidence(me.id, "blocked", { planId }, { today: TODAY });
    expect(blocked.tasks.map((t) => t.title)).toEqual(["today"]);
    expect(blocked.logs).toHaveLength(2);
    const actual = await getEvidence(me.id, "actual", { planId }, { today: TODAY });
    expect(actual.logs).toHaveLength(3);
    expect(actual.logs.some((l) => l.blockerReason === "삭제 대상")).toBe(false);
    const all = await getEvidence(me.id, "planned", {}, { today: TODAY });
    expect(all.tasks).toHaveLength(5); // 전체 계획, 삭제 제외
  });

  it("완료 수는 정확히 1 증가한다 (중복 완료 후 집계)", async () => {
    const before = (await getStats(me.id, { planId }, { today: TODAY })).metrics.completedCount;
    await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        call(completeRoute.POST, { params: { id: ids.today }, headers: { "idempotency-key": `stats-dup-${i}-x` }, body: { expectedCycle: 0 } }),
      ),
    );
    const after = await getStats(me.id, { planId }, { today: TODAY });
    expect(after.metrics.completedCount).toBe(before + 1);
  });
});

describe("reviews → next plan (C33)", () => {
  it("회고는 저장 시점 스냅샷을 보존하고, 개선점은 다음 계획과 DB 관계로 연결된다", async () => {
    const rv = await call(reviewsRoute.POST, {
      body: { planId, wentWell: "매일 기록함", difficulties: "환경 설정", improvement: "환경 설정 시간을 따로 30분 확보" },
    });
    expect(rv.status).toBe(201);
    expect(rv.json.snapshot.metrics.plannedCount).toBe(4);
    expect(rv.json.periodStart).toBe(basePlan.startDate);

    // 이후 데이터가 바뀌어도 스냅샷은 그대로
    await call(tasksRoute.POST, { body: { planId, title: "추가", priority: "low", estimatedMinutes: 5 } });
    const again = await call(reviewRoute.GET, { params: { id: rv.json.id } });
    expect(again.json.snapshot.metrics.plannedCount).toBe(4);

    const next = await call(plansRoute.POST, {
      body: { ...basePlan, title: "다음 계획", startDate: "2027-01-01", endDate: "2027-01-31", fromReviewId: rv.json.id },
    });
    expect(next.status).toBe(201);
    expect(next.json.carriedImprovement).toBe("환경 설정 시간을 따로 30분 확보");
    const linked = await call(reviewRoute.GET, { params: { id: rv.json.id } });
    expect(linked.json.nextPlanId).toBe(next.json.id);
    expect(linked.json.nextPlanTitle).toBe("다음 계획");
    const detail = await call(planRoute.GET, { params: { id: next.json.id } });
    expect(detail.json.sourceReview.id).toBe(rv.json.id);

    // 같은 회고를 두 번 반영할 수 없음
    const dup = await call(plansRoute.POST, { body: { ...basePlan, title: "중복", fromReviewId: rv.json.id } });
    expect(dup.status).toBe(409);
  });
});
