import "server-only";
import { and, asc, eq, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import type { ActualSnapshotItem, PlanSnapshotItem } from "@/db/schema";
import { todayKst } from "@/lib/time";
import { AppError, badRequest, conflict, notFound } from "./errors";

const { observationRuns: runs, dailyObservations: days, observationRuleChanges: changes, tasks, plans, executionLogs: logs } = schema;

/**
 * 5일 관찰 실험 정의. 시작 후에는 DB 트리거로 고정된다(pace_observation_run_frozen).
 * 지표: 하루 |실제 시간 합계 − 예상 시간 합계| (분).
 */
export const OBSERVATION_DEFINITION = {
  question: "가용 시간의 20%를 여유로 남기면 abs(실제 시간 합계 − 예상 시간 합계)가 줄어드는가?",
  metricName: "하루 계획 오차",
  unit: "분",
  metricFormula:
    "abs(실제 시간 합계 − 예상 시간 합계). 예상 = 그날 계획 확정 시 고른 할 일의 예상 시간 합. 실제 = 그 할 일들의 실행 기록 중 시작 시각이 그날(Asia/Seoul)이고 종료된 기록의 실제 시간(휴식 제외) 합.",
  missingPolicy:
    "기록하지 못한 날은 값을 추정해 채우지 않고 건너뛴다. 다음에 기록한 날이 다음 차수가 된다. 실행 기록이 하나도 없으면 '실제 0분'을 본인이 확인해야만 확정된다.",
  duplicatePolicy:
    "같은 날짜·같은 차수는 한 번만 저장(DB UNIQUE). 같은 할 일의 같은 시작 시각 중복 실행 기록은 서버가 409 로 거절한다.",
  outlierPolicy: "이상치를 제거하거나 보정하지 않는다. 의심되는 값은 메모로 남기고 그대로 집계한다.",
  roundingPolicy: "저장은 정수 분, 평균·차이 표시는 소수점 첫째 자리(반올림).",
  weekStartDay: "monday",
  timezone: "Asia/Seoul",
  ruleBefore: "기존 방식: 가용 시간 안에서 평소처럼 계획한다(여유 비율 제한 없음).",
  ruleAfter: "변경 규칙: 가용 시간의 80% 이하만 계획하고 20%는 여유로 남긴다.",
  afterMaxRatio: "0.80",
} as const;

export const AFTER_MAX_RATIO = 0.8;
export const maxPlannedAfter = (available: number) => Math.floor(available * AFTER_MAX_RATIO);

export const planDaySchema = z
  .object({
    availableMinutes: z.number().int().min(1, "가용 시간은 1분 이상이어야 합니다.").max(1440, "가용 시간은 하루 1440분 이하입니다."),
    taskIds: z.array(z.string().uuid()).min(1, "오늘 계획할 할 일을 1개 이상 고르세요.").max(50),
    notes: z.string().max(1000).optional().default(""),
  })
  .strict();

export const recordDaySchema = z
  .object({
    confirmedNoWork: z.boolean().optional().default(false),
    notes: z.string().max(1000).optional(),
  })
  .strict();

export const ruleChangeSchema = z
  .object({
    reason: z.string().trim().min(5, "변경 이유를 5자 이상 적어 주세요.").max(1000),
  })
  .strict();

type Opts = { now?: Date };
const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

async function activeRun(userId: string) {
  const [r] = await getDb()
    .select()
    .from(runs)
    .where(and(eq(runs.userId, userId), eq(runs.status, "active")));
  return r ?? null;
}

/** 실험 시작: 정의를 고정 저장. 사용자당 진행 중 실험은 1개(부분 UNIQUE 인덱스) */
export async function startRun(userId: string, opts: Opts = {}) {
  if (await activeRun(userId)) throw conflict("RUN_ALREADY_ACTIVE", "이미 진행 중인 5일 관찰이 있습니다.");
  const d = OBSERVATION_DEFINITION;
  const [r] = await getDb()
    .insert(runs)
    .values({ userId, ...d, startDate: todayKst(opts.now) })
    .returning();
  return r;
}

/**
 * 오늘의 계획 확정. 차수는 서버가 정한다(직전 차수 + 1). 날짜는 서버 시각의 오늘(Asia/Seoul)만 허용.
 * - 직전 차수가 기록 확정되어야 다음 차수를 계획할 수 있다.
 * - 3일차부터는 규칙 변경 기록이 있어야 하고, 계획 합계가 가용 시간의 80% 이하여야 한다.
 */
export async function planDay(userId: string, raw: unknown, opts: Opts = {}) {
  const input = planDaySchema.parse(raw);
  const today = todayKst(opts.now);
  const db = getDb();
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select()
      .from(runs)
      .where(and(eq(runs.userId, userId), eq(runs.status, "active")))
      .for("update");
    if (!run) throw conflict("NO_ACTIVE_RUN", "진행 중인 5일 관찰이 없습니다. 먼저 관찰을 시작하세요.");
    const all = await tx
      .select()
      .from(days)
      .where(and(eq(days.runId, run.id), eq(days.userId, userId)))
      .orderBy(asc(days.plannedAt));
    // 지난 날짜의 미확정 계획은 누락(missed)으로 남긴다. 값은 채우지 않는다.
    for (const d of all) {
      if (d.status === "planned" && d.observedDate < today) {
        await tx.update(days).set({ status: "missed" }).where(and(eq(days.id, d.id), eq(days.userId, userId)));
        d.status = "missed";
      }
    }
    const open = all.find((d) => d.status === "planned");
    if (open) throw conflict("DAY_ALREADY_USED", "오늘은 이미 계획을 확정했습니다. 오늘 기록을 확정하세요.");
    const prev = all.filter((d) => d.status === "recorded");
    if (all.some((d) => d.observedDate >= today)) throw conflict("DAY_ALREADY_USED", "오늘은 이미 관찰 기록이 있습니다. 내일 다음 차수를 계획하세요.");
    if (today < run.startDate) throw badRequest("관찰 시작일 이전 날짜에는 기록할 수 없습니다.");
    const dayNumber = prev.length + 1;
    if (dayNumber > 5) throw conflict("RUN_FINISHED", "5일 관찰이 이미 끝났습니다.");
    const ruleVersion = dayNumber >= 3 ? 2 : 1;
    if (ruleVersion === 2) {
      const [c] = await tx.select({ id: changes.id }).from(changes).where(and(eq(changes.runId, run.id), eq(changes.userId, userId)));
      if (!c) throw conflict("RULE_CHANGE_REQUIRED", "2일차 기록 뒤 규칙 변경을 먼저 기록해야 3일차를 계획할 수 있습니다.");
    }

    const ids = [...new Set(input.taskIds)];
    const rows = await tx
      .select({ id: tasks.id, title: tasks.title, estimatedMinutes: tasks.estimatedMinutes, planTitle: plans.title })
      .from(tasks)
      .innerJoin(plans, and(eq(plans.id, tasks.planId), eq(plans.userId, tasks.userId)))
      .where(and(eq(tasks.userId, userId), inArray(tasks.id, ids), isNull(tasks.deletedAt)));
    // 남의 할 일이나 없는 할 일이 섞이면 존재를 드러내지 않고 404
    if (rows.length !== ids.length) throw notFound("할 일");
    const snapshot: PlanSnapshotItem[] = ids.map((id) => {
      const t = rows.find((r) => r.id === id)!;
      return { taskId: t.id, title: t.title, planTitle: t.planTitle, estimatedMinutes: t.estimatedMinutes };
    });
    const planned = snapshot.reduce((a, s) => a + s.estimatedMinutes, 0);
    if (ruleVersion === 2 && planned > maxPlannedAfter(input.availableMinutes))
      throw new AppError(
        400,
        "OVER_PLAN_LIMIT",
        `변경 규칙: 계획 합계 ${planned}분이 가용 시간 ${input.availableMinutes}분의 80%(${maxPlannedAfter(input.availableMinutes)}분)를 넘습니다.`,
      );
    if (ruleVersion === 1 && planned > input.availableMinutes * 3)
      throw badRequest("계획 합계가 가용 시간의 3배를 넘습니다. 입력값을 확인하세요.");

    const [d] = await tx
      .insert(days)
      .values({
        runId: run.id,
        userId,
        dayNumber,
        observedDate: today,
        ruleVersion,
        availableMinutes: input.availableMinutes,
        plannedMinutes: planned,
        planSnapshot: snapshot,
        sourceTaskIds: ids,
        notes: input.notes,
      })
      .returning();
    return d;
  });
}

/** 기록 확정 전 미리보기: 그날 계획한 할 일들의 실행 기록 합계 */
async function collectActual(userId: string, d: typeof days.$inferSelect, db = getDb()) {
  const rows = await db
    .select({
      id: logs.id,
      taskId: logs.taskId,
      startedAt: logs.startedAt,
      endedAt: logs.endedAt,
      actualMinutes: logs.actualMinutes,
    })
    .from(logs)
    .where(
      and(
        eq(logs.userId, userId),
        inArray(logs.taskId, d.sourceTaskIds),
        isNull(logs.deletedAt),
        sql`(${logs.startedAt} at time zone 'Asia/Seoul')::date = ${d.observedDate}::date`,
      ),
    )
    .orderBy(asc(logs.startedAt), asc(logs.id));
  const running = rows.filter((r) => r.endedAt === null).length;
  const done = rows.filter((r) => r.endedAt !== null);
  const snapshot: ActualSnapshotItem[] = done.map((r) => ({
    logId: r.id,
    taskId: r.taskId,
    startedAt: r.startedAt.toISOString(),
    endedAt: r.endedAt!.toISOString(),
    actualMinutes: r.actualMinutes ?? 0,
  }));
  return { running, snapshot, actual: snapshot.reduce((a, s) => a + s.actualMinutes, 0) };
}

/**
 * 오늘 기록 확정: 실행 기록에서 실제 시간을 서버가 계산해 저장(사용자 입력 숫자를 받지 않음).
 * 확정은 그 차수의 날짜 당일에만 가능하다.
 */
export async function recordDay(userId: string, dayId: string, raw: unknown, opts: Opts = {}) {
  const input = recordDaySchema.parse(raw);
  const today = todayKst(opts.now);
  const db = getDb();
  return db.transaction(async (tx) => {
    const [d] = await tx.select().from(days).where(and(eq(days.id, dayId), eq(days.userId, userId))).for("update");
    if (!d) throw notFound("관찰 기록");
    if (d.status === "recorded") throw conflict("ALREADY_RECORDED", "이미 확정된 기록입니다. 확정된 값은 바꿀 수 없습니다.");
    if (d.observedDate !== today)
      throw conflict("NOT_OBSERVED_DATE", `${d.observedDate} 의 기록은 그날에만 확정할 수 있습니다. 지난 날짜는 누락으로 남습니다.`);
    const { running, snapshot, actual } = await collectActual(userId, d, tx as unknown as ReturnType<typeof getDb>);
    if (running > 0) throw conflict("TIMER_RUNNING", "진행 중인 실행 기록을 먼저 종료하세요.");
    if (snapshot.length === 0 && !input.confirmedNoWork)
      throw new AppError(400, "NO_LOGS_CONFIRM", "오늘 계획한 할 일의 실행 기록이 없습니다. 실제 0분이 맞으면 확인란을 체크하세요.");
    const [u] = await tx
      .update(days)
      .set({
        status: "recorded",
        actualMinutes: actual,
        metricValue: Math.abs(actual - d.plannedMinutes),
        sourceExecutionLogIds: snapshot.map((s) => s.logId),
        actualSnapshot: snapshot,
        confirmedNoWork: snapshot.length === 0,
        notes: input.notes ?? d.notes,
        recordedAt: sql`now()`,
      })
      .where(and(eq(days.id, d.id), eq(days.userId, userId)))
      .returning();
    if (u.dayNumber === 5) await tx.update(runs).set({ status: "completed" }).where(and(eq(runs.id, d.runId), eq(runs.userId, userId)));
    return u;
  });
}

/** 규칙 변경: 1·2일차 기록 확정 뒤, 3일차 계획 전에 정확히 한 번 */
export async function changeRule(userId: string, raw: unknown) {
  const input = ruleChangeSchema.parse(raw);
  const db = getDb();
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select()
      .from(runs)
      .where(and(eq(runs.userId, userId), eq(runs.status, "active")))
      .for("update");
    if (!run) throw conflict("NO_ACTIVE_RUN", "진행 중인 5일 관찰이 없습니다.");
    const [existing] = await tx.select({ id: changes.id }).from(changes).where(eq(changes.runId, run.id));
    if (existing) throw conflict("RULE_ALREADY_CHANGED", "규칙 변경은 한 번만 기록할 수 있습니다.");
    const rec = await tx
      .select()
      .from(days)
      .where(and(eq(days.runId, run.id), eq(days.userId, userId)))
      .orderBy(asc(days.dayNumber));
    const d1 = rec.find((x) => x.dayNumber === 1 && x.status === "recorded");
    const d2 = rec.find((x) => x.dayNumber === 2 && x.status === "recorded");
    if (!d1 || !d2) throw conflict("NEED_TWO_DAYS", "1·2일차 기록을 모두 확정한 뒤에 규칙을 바꿀 수 있습니다.");
    if (rec.some((x) => x.dayNumber >= 3 && x.status !== "missed")) throw conflict("TOO_LATE", "3일차가 이미 시작되어 규칙을 바꿀 수 없습니다.");
    const [c] = await tx
      .insert(changes)
      .values({
        runId: run.id,
        userId,
        beforeRule: run.ruleBefore,
        afterRule: run.ruleAfter,
        reason: input.reason,
        day1RecordId: d1.id,
        day2RecordId: d2.id,
      })
      .returning();
    return c;
  });
}

/** LAB 화면·API 용 전체 상태. 가장 최근 실험 1개 */
export async function getLab(userId: string, opts: Opts = {}) {
  const db = getDb();
  const [run] = await db
    .select()
    .from(runs)
    .where(eq(runs.userId, userId))
    .orderBy(sql`${runs.startedAt} desc`)
    .limit(1);
  const today = todayKst(opts.now);
  if (!run) return { today, definition: OBSERVATION_DEFINITION, run: null, days: [], ruleChange: null, summary: null, next: "start" as const, preview: null };
  const list = await db.select().from(days).where(and(eq(days.runId, run.id), eq(days.userId, userId))).orderBy(asc(days.plannedAt));
  const [ruleChange] = await db.select().from(changes).where(and(eq(changes.runId, run.id), eq(changes.userId, userId)));
  const recorded = list.filter((d) => d.status === "recorded");
  const metric = (xs: typeof recorded) => xs.map((d) => d.metricValue!);
  const before = metric(recorded.filter((d) => d.ruleVersion === 1));
  const after = metric(recorded.filter((d) => d.ruleVersion === 2));
  const all = metric(recorded);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const summary = {
    before: { days: before.length, total: sum(before), average: avg(before) },
    after: { days: after.length, total: sum(after), average: avg(after) },
    all: { days: all.length, total: sum(all), average: avg(all) },
    // 변화량 = 변경 후 평균 − 변경 전 평균 (음수면 오차가 줄었다는 뜻). 둘 다 있을 때만
    difference: before.length && after.length ? round1(avg(after)! - avg(before)!) : null,
    complete: recorded.length === 5,
  };
  const last = list.at(-1);
  let next: "start" | "plan" | "record" | "change_rule" | "wait" | "done";
  if (run.status === "completed") next = "done";
  else if (last && last.status === "planned") next = last.observedDate === today ? "record" : "plan";
  else if (recorded.length === 2 && !ruleChange) next = "change_rule";
  else if (list.some((d) => d.observedDate >= today)) next = "wait";
  else next = "plan";
  // 기한이 지나 확정 못 한 차수: 누락으로 남고, 다음 차수 계획을 막지 않도록 서버가 정리하지 않는다(값 추정 금지).
  const open = last && last.status === "planned" && last.observedDate === today ? last : null;
  const preview = open ? await collectActual(userId, open) : null;
  return {
    today,
    definition: OBSERVATION_DEFINITION,
    run: { ...run, afterMaxRatio: run.afterMaxRatio === null ? null : Number(run.afterMaxRatio) },
    days: list,
    ruleChange: ruleChange ?? null,
    summary,
    next,
    preview: preview && { running: preview.running, logs: preview.snapshot.length, actual: preview.actual, planned: open!.plannedMinutes },
  };
}

/** LAB 계획 화면에서 고를 수 있는 내 할 일 (삭제 안 됨, 완료 안 됨) */
export async function selectableTasks(userId: string) {
  return getDb()
    .select({ id: tasks.id, title: tasks.title, estimatedMinutes: tasks.estimatedMinutes, planTitle: plans.title, status: tasks.status })
    .from(tasks)
    .innerJoin(plans, and(eq(plans.id, tasks.planId), eq(plans.userId, tasks.userId)))
    .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt), sql`${tasks.status} <> 'done'`, isNotNull(tasks.estimatedMinutes)))
    .orderBy(asc(plans.title), asc(tasks.title));
}
