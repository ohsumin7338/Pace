import "server-only";
import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { getDb, schema, type DbOrTx } from "@/db/client";
import {
  blockerLogs,
  computeFacts,
  computeMetrics,
  dailyTrend,
  isValidLog,
  perPlan,
  type AggLog,
  type AggTask,
} from "@/lib/aggregate";
import { formatDate, todayKst } from "@/lib/time";
import { METRICS, statsQuerySchema, type Metric, type StatsQuery } from "@/lib/validation";
import { notFound } from "./errors";

export type { Metric };
const { tasks, plans, executionLogs } = schema;
export const SCHEMA_VERSION = "3.0.0";

export type Scope = {
  planId: string | null;
  planTitle: string | null;
  from: string | null;
  to: string | null;
  today: string;
  description: string;
  conditions: string[];
};

async function loadScope(userId: string, q: StatsQuery, today: string, db: DbOrTx) {
  let planTitle: string | null = null;
  if (q.planId) {
    const [p] = await db.select({ title: plans.title }).from(plans).where(and(eq(plans.id, q.planId), eq(plans.userId, userId)));
    if (!p) throw notFound("계획");
    planTitle = p.title;
  }
  // 집계·근거는 세션 사용자의 기록만
  const where: SQL[] = [eq(tasks.userId, userId), isNull(tasks.deletedAt)];
  if (q.planId) where.push(eq(tasks.planId, q.planId));
  if (q.from) where.push(sql`${tasks.dueDate} >= ${q.from}`);
  if (q.to) where.push(sql`${tasks.dueDate} <= ${q.to}`);
  const taskRows = await db
    .select({
      id: tasks.id,
      planId: tasks.planId,
      planTitle: plans.title,
      title: tasks.title,
      status: tasks.status,
      dueDate: tasks.dueDate,
      estimatedMinutes: tasks.estimatedMinutes,
      priority: tasks.priority,
    })
    .from(tasks)
    .innerJoin(plans, and(eq(plans.id, tasks.planId), eq(plans.userId, tasks.userId)))
    .where(and(...where))
    .orderBy(asc(tasks.dueDate), asc(tasks.createdAt), asc(tasks.id));
  const ids = taskRows.map((t) => t.id);
  const logRows = ids.length
    ? await db
        .select()
        .from(executionLogs)
        .where(and(eq(executionLogs.userId, userId), inArray(executionLogs.taskId, ids), isNull(executionLogs.deletedAt)))
        .orderBy(asc(executionLogs.startedAt), asc(executionLogs.id))
    : [];
  const logs: AggLog[] = logRows.map((l) => ({
    id: l.id,
    taskId: l.taskId,
    startedAt: l.startedAt.toISOString(),
    endedAt: l.endedAt?.toISOString() ?? null,
    breakMinutes: l.breakMinutes,
    actualMinutes: l.actualMinutes,
    blockerReason: l.blockerReason,
    memo: l.memo,
  }));

  const conditions = [
    q.planId ? `계획: ${planTitle}` : "계획: 전체 계획",
    "삭제된 할 일 제외",
    q.from || q.to
      ? `마감일 기준 기간: ${q.from ? formatDate(q.from) : "처음"} ~ ${q.to ? formatDate(q.to) : "끝"} (마감일 없는 할 일 제외)`
      : "기간: 전체 (마감일과 무관하게 모든 할 일)",
    `지연 기준일: ${formatDate(today)} (한국 시간, 오늘 마감은 지연 아님)`,
  ];
  const scope: Scope = {
    planId: q.planId ?? null,
    planTitle,
    from: q.from ?? null,
    to: q.to ?? null,
    today,
    description: conditions.join(" · "),
    conditions,
  };
  return { scope, tasks: taskRows as AggTask[], logs };
}

export async function getStats(userId: string, raw: unknown, opts: { today?: string; db?: DbOrTx } = {}) {
  const q = statsQuerySchema.parse(raw);
  const today = opts.today ?? todayKst();
  const db = opts.db ?? getDb();
  const { scope, tasks: t, logs } = await loadScope(userId, q, today, db);
  const facts = computeFacts(t, logs, today);
  const metrics = computeMetrics(facts);
  const ids = new Set(facts.map((f) => f.id));
  const titleOf = new Map(facts.map((f) => [f.id, f.title]));
  return {
    schemaVersion: SCHEMA_VERSION,
    computedAt: new Date().toISOString(),
    scope,
    metrics,
    perPlan: perPlan(facts),
    perTask: facts.map((f) => ({
      id: f.id,
      title: f.title,
      planTitle: f.planTitle,
      estimatedMinutes: f.estimatedMinutes,
      actualMinutes: f.actualMinutes,
      diffMinutes: f.diffMinutes,
      isDone: f.isDone,
    })),
    trend: dailyTrend(logs, ids),
    blockers: blockerLogs(logs, ids).map((l) => ({ ...l, taskTitle: titleOf.get(l.taskId) ?? "" })),
    taskIds: facts.map((f) => f.id),
  };
}
export type Stats = Awaited<ReturnType<typeof getStats>>;

export const METRIC_LABEL: Record<Metric, string> = {
  planned: "계획 수",
  completed: "완료 수",
  delayed: "지연 수",
  blocked: "막힘 수",
  estimated: "예상 시간",
  actual: "실제 시간",
  diff: "시간 차이",
};

export const METRIC_RULE: Record<Metric, string> = {
  planned: "집계 범위에 속한 삭제되지 않은 할 일 전체",
  completed: "집계 대상 할 일 중 현재 상태가 '완료'인 할 일",
  delayed: "집계 대상 할 일 중 미완료이며 마감일이 오늘(한국 시간)보다 이전인 할 일",
  blocked: "집계 대상 할 일 중 막힘 사유가 1건 이상 기록된 서로 다른 할 일 (같은 할 일의 여러 막힘은 1건)",
  estimated: "집계 대상 할 일의 예상 시간(분) 합계",
  actual: "집계 대상 할 일에 연결된 유효 실행 기록(종료됨·삭제 안 됨)의 실제 소요 시간(분) 합계",
  diff: "실제 시간 − 예상 시간 (양수 = 예상보다 더 걸림)",
};

/** 집계 근거: getStats 와 같은 원본·같은 규칙으로 해당 지표를 구성한 기록만 반환 */
export async function getEvidence(userId: string, metricRaw: string, raw: unknown, opts: { today?: string; db?: DbOrTx } = {}) {
  const metric = (METRICS as readonly string[]).includes(metricRaw) ? (metricRaw as Metric) : null;
  if (!metric) throw notFound("지표");
  const q = statsQuerySchema.parse(raw);
  const today = opts.today ?? todayKst();
  const db = opts.db ?? getDb();
  const { scope, tasks: t, logs } = await loadScope(userId, q, today, db);
  const facts = computeFacts(t, logs, today);
  const metrics = computeMetrics(facts);
  const ids = new Set(facts.map((f) => f.id));
  const titleOf = new Map(facts.map((f) => [f.id, f.title]));

  let taskRows = facts;
  let logRows: (AggLog & { taskTitle: string })[] = [];
  let total = 0;
  switch (metric) {
    case "planned":
      total = facts.length;
      break;
    case "completed":
      taskRows = facts.filter((f) => f.isDone);
      total = taskRows.length;
      break;
    case "delayed":
      taskRows = facts.filter((f) => f.isDelayed);
      total = taskRows.length;
      break;
    case "blocked":
      taskRows = facts.filter((f) => f.isBlocked);
      logRows = blockerLogs(logs, ids).map((l) => ({ ...l, taskTitle: titleOf.get(l.taskId) ?? "" }));
      total = taskRows.length;
      break;
    case "estimated":
      total = facts.reduce((s, f) => s + f.estimatedMinutes, 0);
      break;
    case "actual":
      taskRows = facts.filter((f) => f.validLogCount > 0);
      logRows = logs.filter((l) => ids.has(l.taskId) && isValidLog(l)).map((l) => ({ ...l, taskTitle: titleOf.get(l.taskId) ?? "" }));
      total = logRows.reduce((s, l) => s + (l.actualMinutes ?? 0), 0);
      break;
    case "diff":
      total = facts.reduce((s, f) => s + f.diffMinutes, 0);
      break;
  }
  const metricValue = {
    planned: metrics.plannedCount,
    completed: metrics.completedCount,
    delayed: metrics.delayedCount,
    blocked: metrics.blockedCount,
    estimated: metrics.estimatedMinutes,
    actual: metrics.actualMinutes,
    diff: metrics.diffMinutes,
  }[metric];
  return {
    metric,
    label: METRIC_LABEL[metric],
    rule: METRIC_RULE[metric],
    unit: ["estimated", "actual", "diff"].includes(metric) ? "minutes" : "count",
    scope,
    metricValue,
    evidenceTotal: total,
    matches: metricValue === total,
    tasks: taskRows,
    logs: logRows,
  };
}
export type Evidence = Awaited<ReturnType<typeof getEvidence>>;
