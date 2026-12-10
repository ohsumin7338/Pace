import "server-only";
import { createHash } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema, type Tx } from "@/db/client";
import { completeSchema, idempotencyKeySchema, uncompleteSchema } from "@/lib/validation";
import { AppError, conflict, notFound } from "./errors";
import { insertLog, logDto } from "./logs";

const { tasks, taskCompletions, idempotencyKeys } = schema;

/*
 * 완료 중복 방지 설계 (C21·C22)
 * 1) 할 일 행 잠금(SELECT … FOR UPDATE): 같은 할 일에 대한 완료/완료 취소 요청을 DB 에서 직렬화
 * 2) Idempotency-Key: (scope, key) PK 로 같은 요청 재전송 시 저장된 결과를 그대로 반환
 * 3) 완료 주기(completion_cycle) 검증: expectedCycle 이 현재 주기와 맞지 않는 늦게 도착한 요청 거부
 * 4) 상태 전이 검증: done 상태에서 같은 주기 완료 요청 → 새 기록 없이 기존 완료 결과 반환
 * 5) DB 제약: task_completions(task_id) WHERE revoked_at IS NULL 부분 UNIQUE, (task_id, cycle) UNIQUE,
 *    완료 상태 ⇔ 활성 완료 기록 일관성 DEFERRED 제약 트리거
 * 6) 완료(또는 취소) + 완료 이력 + 함께 제출된 실행 기록을 하나의 트랜잭션으로 저장
 */

type Outcome = "completed" | "already_completed" | "uncompleted" | "already_uncompleted";
export type CompletionResult = {
  outcome: Outcome;
  replayed: boolean;
  task: { id: string; status: string; completionCycle: number; version: number; completedAt: string | null };
  completion: { id: string; cycle: number; completedAt: string; revokedAt: string | null; executionLogId: string | null } | null;
  executionLog?: ReturnType<typeof logDto> | null;
};

function hashRequest(op: string, taskId: string, body: unknown) {
  return createHash("sha256").update(JSON.stringify({ op, taskId, body })).digest("hex");
}

/** 인가: 세션 사용자의 할 일만 잠금. 남의 할 일이면 완료 기록을 만들기 전에 404 */
async function lockTask(tx: Tx, userId: string, taskId: string) {
  const [t] = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .for("update");
  if (!t) throw notFound("할 일");
  return t;
}

async function findReplay(tx: Tx, userId: string, scope: string, key: string, hash: string) {
  const [row] = await tx
    .select()
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key), eq(idempotencyKeys.userId, userId)));
  if (!row) return null;
  if (row.requestHash !== hash)
    throw new AppError(422, "IDEMPOTENCY_KEY_REUSED", "같은 Idempotency-Key 로 다른 내용의 요청을 보낼 수 없습니다.");
  return { status: row.statusCode, body: { ...(row.response as CompletionResult), replayed: true } };
}

function completionDto(c: typeof taskCompletions.$inferSelect | undefined) {
  if (!c) return null;
  return {
    id: c.id,
    cycle: c.cycle,
    completedAt: c.completedAt.toISOString(),
    revokedAt: c.revokedAt?.toISOString() ?? null,
    executionLogId: c.executionLogId,
  };
}

function taskState(t: typeof tasks.$inferSelect) {
  return {
    id: t.id,
    status: t.status,
    completionCycle: t.completionCycle,
    version: t.version,
    completedAt: t.completedAt?.toISOString() ?? null,
  };
}

export async function completeTask(userId: string, taskId: string, keyRaw: string | null, raw: unknown) {
  const key = idempotencyKeySchema.parse(keyRaw ?? "");
  const input = completeSchema.parse(raw);
  const scope = `complete:${taskId}`; // 할 일 ID 는 소유자 확인 뒤에만 쓰이므로 사용자 간 충돌 없음
  const hash = hashRequest("complete", taskId, input);
  const db = getDb();
  return db.transaction(async (tx) => {
    const t = await lockTask(tx, userId, taskId);
    const replay = await findReplay(tx, userId, scope, key, hash);
    if (replay) return replay;

    let status = 201;
    let body: CompletionResult;
    if (t.status === "done") {
      if (t.completionCycle !== input.expectedCycle + 1) {
        throw conflict("STALE_CYCLE", "이미 처리된 이전 완료 주기의 요청입니다. 화면을 새로고침하세요.", taskState(t));
      }
      const [active] = await tx
        .select()
        .from(taskCompletions)
        .where(and(eq(taskCompletions.taskId, taskId), eq(taskCompletions.userId, userId), isNull(taskCompletions.revokedAt)));
      status = 200;
      body = { outcome: "already_completed", replayed: false, task: taskState(t), completion: completionDto(active) };
    } else {
      if (t.completionCycle !== input.expectedCycle) {
        throw conflict("STALE_CYCLE", "완료 취소 이전에 보낸 요청이거나 오래된 화면의 요청입니다. 새로고침 후 다시 시도하세요.", taskState(t));
      }
      const cycle = t.completionCycle + 1;
      const log = input.executionLog ? await insertLog(tx, userId, taskId, input.executionLog) : null;
      const [c] = await tx
        .insert(taskCompletions)
        .values({ userId, taskId, cycle, idempotencyKey: key, executionLogId: log?.id ?? null })
        .returning();
      const [nt] = await tx
        .update(tasks)
        .set({ status: "done", completedAt: c.completedAt, completionCycle: cycle, version: t.version + 1, updatedAt: sql`now()` })
        .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), eq(tasks.completionCycle, t.completionCycle)))
        .returning();
      body = {
        outcome: "completed",
        replayed: false,
        task: taskState(nt),
        completion: completionDto(c),
        executionLog: log ? logDto(log) : null,
      };
    }
    await tx.insert(idempotencyKeys).values({ userId, scope, key, requestHash: hash, statusCode: status, response: body });
    return { status, body };
  });
}

export async function uncompleteTask(userId: string, taskId: string, keyRaw: string | null, raw: unknown) {
  const key = idempotencyKeySchema.parse(keyRaw ?? "");
  const input = uncompleteSchema.parse(raw);
  const scope = `uncomplete:${taskId}`;
  const hash = hashRequest("uncomplete", taskId, input);
  const db = getDb();
  return db.transaction(async (tx) => {
    const t = await lockTask(tx, userId, taskId);
    const replay = await findReplay(tx, userId, scope, key, hash);
    if (replay) return replay;

    let body: CompletionResult;
    if (t.status !== "done") {
      if (t.completionCycle !== input.expectedCycle) {
        throw conflict("STALE_CYCLE", "현재 완료 주기와 맞지 않는 요청입니다. 새로고침하세요.", taskState(t));
      }
      const [last] = await tx
        .select()
        .from(taskCompletions)
        .where(and(eq(taskCompletions.taskId, taskId), eq(taskCompletions.userId, userId), eq(taskCompletions.cycle, t.completionCycle)));
      body = { outcome: "already_uncompleted", replayed: false, task: taskState(t), completion: completionDto(last) };
    } else {
      if (t.completionCycle !== input.expectedCycle) {
        throw conflict("STALE_CYCLE", "현재 완료 주기와 맞지 않는 요청입니다. 새로고침하세요.", taskState(t));
      }
      const [c] = await tx
        .update(taskCompletions)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(taskCompletions.taskId, taskId), eq(taskCompletions.userId, userId), eq(taskCompletions.cycle, t.completionCycle), isNull(taskCompletions.revokedAt)))
        .returning();
      if (!c) throw new AppError(500, "INCONSISTENT", "활성 완료 기록을 찾을 수 없습니다.");
      const [nt] = await tx
        .update(tasks)
        .set({ status: "in_progress", completedAt: null, version: t.version + 1, updatedAt: sql`now()` })
        .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
        .returning();
      body = { outcome: "uncompleted", replayed: false, task: taskState(nt), completion: completionDto(c) };
    }
    await tx.insert(idempotencyKeys).values({ userId, scope, key, requestHash: hash, statusCode: 200, response: body });
    return { status: 200, body };
  });
}
