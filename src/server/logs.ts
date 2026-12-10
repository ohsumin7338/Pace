import "server-only";
import { and, asc, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { getDb, schema, type DbOrTx, type Tx } from "@/db/client";
import { logCreateSchema, logStopSchema, logUpdateSchema, zUuid } from "@/lib/validation";
import { AppError, notFound } from "./errors";

const { executionLogs, tasks, plans } = schema;
type LogRow = typeof executionLogs.$inferSelect;

export function logDto(l: LogRow) {
  return {
    ...l,
    startedAt: l.startedAt.toISOString(),
    endedAt: l.endedAt?.toISOString() ?? null,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
    deletedAt: l.deletedAt?.toISOString() ?? null,
  };
}
export type LogDto = ReturnType<typeof logDto> & { taskTitle?: string; planId?: string; planTitle?: string };

function validateTimes(startedAt: Date, endedAt: Date | null, breakMinutes: number) {
  if (!endedAt) return;
  const span = endedAt.getTime() - startedAt.getTime();
  if (span <= 0) throw new AppError(400, "VALIDATION_ERROR", "종료 시각은 시작 시각보다 늦어야 합니다.");
  if (span > 24 * 3600_000) throw new AppError(400, "VALIDATION_ERROR", "실행 기록 1건은 24시간을 넘을 수 없습니다.");
  if (breakMinutes > Math.floor(span / 60000)) throw new AppError(400, "VALIDATION_ERROR", "휴식 시간이 전체 시간보다 깁니다.");
}

/** 인가: 세션 사용자의 할 일만. 남의 task_id 로 실행 기록을 만들면 404 */
async function lockLiveTask(tx: Tx, userId: string, taskId: string) {
  const [t] = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .for("update");
  if (!t) throw notFound("할 일");
  return t;
}

/** 트랜잭션 내부용: 실행 기록 삽입 (완료 처리와 함께 저장할 때도 사용) */
export async function insertLog(
  tx: Tx,
  userId: string,
  taskId: string,
  v: { startedAt: string; endedAt: string | null; breakMinutes: number; blockerReason: string | null; memo: string },
) {
  const startedAt = new Date(v.startedAt);
  const endedAt = v.endedAt ? new Date(v.endedAt) : null;
  validateTimes(startedAt, endedAt, v.breakMinutes);
  if (!endedAt) {
    const [running] = await tx
      .select({ id: executionLogs.id })
      .from(executionLogs)
      .where(and(eq(executionLogs.taskId, taskId), eq(executionLogs.userId, userId), isNull(executionLogs.endedAt), isNull(executionLogs.deletedAt)));
    if (running) throw new AppError(409, "TIMER_RUNNING", "이 할 일에는 이미 진행 중인 타이머가 있습니다.", { logId: running.id });
  } else {
    // 저장 버튼을 다시 눌러 같은 기록이 두 번 쌓이는 것을 막는다 (할 일 행은 호출자가 잠근 상태)
    const [dup] = await tx
      .select({ id: executionLogs.id })
      .from(executionLogs)
      .where(
        and(
          eq(executionLogs.taskId, taskId),
          eq(executionLogs.userId, userId),
          eq(executionLogs.startedAt, startedAt),
          eq(executionLogs.endedAt, endedAt),
          isNull(executionLogs.deletedAt),
        ),
      );
    if (dup) throw new AppError(409, "DUPLICATE_LOG", "같은 시작·종료 시각의 실행 기록이 이미 저장되어 있습니다.", { logId: dup.id });
  }
  const [row] = await tx
    .insert(executionLogs)
    .values({ userId, taskId, startedAt, endedAt, breakMinutes: v.breakMinutes, blockerReason: v.blockerReason, memo: v.memo })
    .returning();
  return row;
}

export async function createLog(userId: string, raw: unknown) {
  const input = logCreateSchema.parse(raw);
  const db = getDb();
  return db.transaction(async (tx) => {
    const t = await lockLiveTask(tx, userId, input.taskId);
    const row = await insertLog(tx, userId, t.id, input);
    // 실행 기록이 생기면 '예정' 할 일은 '진행 중'으로 (예상 시간·계획 값은 건드리지 않음)
    if (t.status === "todo") {
      await tx
        .update(tasks)
        .set({ status: "in_progress", version: t.version + 1, updatedAt: sql`now()` })
        .where(and(eq(tasks.id, t.id), eq(tasks.userId, userId)));
    }
    return logDto(row);
  });
}

/** 인가: 세션 사용자의 실행 기록만 잠금. 남의 기록이면 수정·종료·삭제 전에 404 */
async function lockLog(tx: Tx, userId: string, id: string) {
  const [l] = await tx
    .select()
    .from(executionLogs)
    .where(and(eq(executionLogs.id, id), eq(executionLogs.userId, userId), isNull(executionLogs.deletedAt)))
    .for("update");
  if (!l) throw notFound("실행 기록");
  const [t] = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, l.taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)));
  if (!t) throw new AppError(409, "TASK_DELETED", "삭제된 할 일의 실행 기록은 변경할 수 없습니다.");
  return l;
}

export async function updateLog(userId: string, id: string, raw: unknown) {
  const input = logUpdateSchema.parse(raw);
  const db = getDb();
  return db.transaction(async (tx) => {
    const cur = await lockLog(tx, userId, id);
    const startedAt = input.startedAt ? new Date(input.startedAt) : cur.startedAt;
    const endedAt = input.endedAt === undefined ? cur.endedAt : input.endedAt ? new Date(input.endedAt) : null;
    const breakMinutes = input.breakMinutes ?? cur.breakMinutes;
    validateTimes(startedAt, endedAt, breakMinutes);
    const [row] = await tx
      .update(executionLogs)
      .set({
        startedAt,
        endedAt,
        breakMinutes,
        blockerReason: input.blockerReason !== undefined ? input.blockerReason : cur.blockerReason,
        memo: input.memo ?? cur.memo,
        updatedAt: sql`now()`,
      })
      .where(and(eq(executionLogs.id, id), eq(executionLogs.userId, userId)))
      .returning();
    return logDto(row);
  });
}

/** 타이머 종료: 종료 시각 미지정 시 서버 현재 시각 사용 */
export async function stopLog(userId: string, id: string, raw: unknown) {
  const input = logStopSchema.parse(raw);
  const db = getDb();
  return db.transaction(async (tx) => {
    const cur = await lockLog(tx, userId, id);
    if (cur.endedAt) throw new AppError(409, "ALREADY_STOPPED", "이미 종료된 실행 기록입니다.");
    const endedAt = input.endedAt ? new Date(input.endedAt) : new Date();
    const breakMinutes = input.breakMinutes ?? cur.breakMinutes;
    validateTimes(cur.startedAt, endedAt, breakMinutes);
    const [row] = await tx
      .update(executionLogs)
      .set({
        endedAt,
        breakMinutes,
        blockerReason: input.blockerReason !== undefined ? input.blockerReason : cur.blockerReason,
        memo: input.memo ?? cur.memo,
        updatedAt: sql`now()`,
      })
      .where(and(eq(executionLogs.id, id), eq(executionLogs.userId, userId)))
      .returning();
    return logDto(row);
  });
}

export async function deleteLog(userId: string, id: string) {
  const db = getDb();
  return db.transaction(async (tx) => {
    await lockLog(tx, userId, id);
    const [linked] = await tx
      .select({ id: schema.taskCompletions.id })
      .from(schema.taskCompletions)
      .where(and(eq(schema.taskCompletions.executionLogId, id), eq(schema.taskCompletions.userId, userId), isNull(schema.taskCompletions.revokedAt)));
    if (linked) throw new AppError(409, "LINKED_TO_COMPLETION", "활성 완료 기록과 함께 저장된 실행 기록은 완료 취소 후 삭제할 수 있습니다.");
    const [row] = await tx
      .update(executionLogs)
      .set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(executionLogs.id, id), eq(executionLogs.userId, userId)))
      .returning();
    return logDto(row);
  });
}

export async function listLogs(
  userId: string,
  filter: { taskId?: string; planId?: string; running?: boolean; limit?: number } = {},
  db: DbOrTx = getDb(),
) {
  const where: SQL[] = [eq(executionLogs.userId, userId), isNull(executionLogs.deletedAt), isNull(tasks.deletedAt)];
  if (filter.taskId) where.push(eq(executionLogs.taskId, zUuid.parse(filter.taskId)));
  if (filter.planId) where.push(eq(tasks.planId, zUuid.parse(filter.planId)));
  if (filter.running) where.push(isNull(executionLogs.endedAt));
  const rows = await db
    .select({ log: executionLogs, taskTitle: tasks.title, planId: tasks.planId, planTitle: plans.title })
    .from(executionLogs)
    .innerJoin(tasks, and(eq(tasks.id, executionLogs.taskId), eq(tasks.userId, executionLogs.userId)))
    .innerJoin(plans, and(eq(plans.id, tasks.planId), eq(plans.userId, tasks.userId)))
    .where(and(...where))
    .orderBy(desc(executionLogs.startedAt), asc(executionLogs.id))
    .limit(Math.min(filter.limit ?? 500, 1000));
  return rows.map((r) => ({ ...logDto(r.log), taskTitle: r.taskTitle, planId: r.planId, planTitle: r.planTitle }));
}
