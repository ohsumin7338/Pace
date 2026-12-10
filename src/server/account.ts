import "server-only";
import { verifyPassword } from "better-auth/crypto";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { getAuth, PASSWORD_MAX, PASSWORD_MIN } from "./auth";
import { AppError } from "./errors";

const { users, sessions, accounts } = schema;

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "현재 비밀번호를 입력하세요.").max(PASSWORD_MAX),
    newPassword: z
      .string()
      .min(PASSWORD_MIN, `새 비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.`)
      .max(PASSWORD_MAX, `새 비밀번호는 ${PASSWORD_MAX}자 이하여야 합니다.`),
  })
  .strict();

export const accountDeleteSchema = z
  .object({
    password: z.string().min(1, "비밀번호를 입력하세요.").max(PASSWORD_MAX),
    confirmText: z.literal("계정 삭제", { message: "확인 문구로 '계정 삭제'를 정확히 입력하세요." }),
  })
  .strict();

/** 세션 값 원문은 내보내지 않는다(앞 4자만 표시) */
export const maskToken = (t: string) => `${t.slice(0, 4)}…(마스킹)`;

export async function getAccount(userId: string, currentSessionId: string) {
  const db = getDb();
  const [u] = await db
    .select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  if (!u) throw new AppError(401, "UNAUTHENTICATED", "로그인이 필요합니다.");
  const rows = await db
    .select({ id: sessions.id, createdAt: sessions.createdAt, expiresAt: sessions.expiresAt, userAgent: sessions.userAgent })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), sql`${sessions.expiresAt} > now()`))
    .orderBy(desc(sessions.createdAt));
  return {
    user: { ...u, createdAt: u.createdAt.toISOString() },
    sessions: rows.map((s) => ({
      id: s.id,
      current: s.id === currentSessionId,
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      userAgent: s.userAgent ? s.userAgent.slice(0, 120) : null,
    })),
  };
}

async function checkPassword(userId: string, password: string) {
  const [acc] = await getDb()
    .select({ password: accounts.password })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
  if (!acc?.password || !(await verifyPassword({ hash: acc.password, password })))
    throw new AppError(400, "INVALID_PASSWORD", "비밀번호가 올바르지 않습니다.");
}

/**
 * 비밀번호 변경: 현재 비밀번호 확인 + 새 비밀번호 정책 검증(Better Auth changePassword)
 * → 현재 세션을 포함한 이 사용자의 모든 세션 행 삭제 → 다시 로그인해야 함.
 * revokeOtherSessions 는 현재 세션을 남기므로 쓰지 않고 직접 전부 지운다.
 */
export async function changePassword(userId: string, h: Headers, raw: unknown) {
  const input = passwordChangeSchema.parse(raw);
  await checkPassword(userId, input.currentPassword);
  await getAuth().api.changePassword({
    headers: h,
    body: { currentPassword: input.currentPassword, newPassword: input.newPassword, revokeOtherSessions: false },
  });
  const removed = await getDb().delete(sessions).where(eq(sessions.userId, userId)).returning({ id: sessions.id });
  return { changed: true, revokedSessions: removed.length, reloginRequired: true };
}

/** 이 기기를 제외한 다른 세션 모두 종료 */
export async function revokeOtherSessions(userId: string, currentSessionId: string) {
  const removed = await getDb()
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, currentSessionId)))
    .returning({ id: sessions.id });
  return { revokedSessions: removed.length };
}

/**
 * 계정 삭제: 비밀번호 재확인 → 한 트랜잭션에서 users 행 삭제.
 * 모든 PDS·관찰·세션·계정 행은 user_id 외래키 ON DELETE CASCADE 로 함께 삭제된다.
 * 추가 전용 테이블(계획 수정 이력·완료 이력·일별 관찰·규칙 변경)은 이 트랜잭션에서
 * pace.deleting_user_id 가 본인 ID 일 때만 그 사용자 행 삭제를 허용한다. 실패하면 전부 롤백.
 */
export async function deleteAccount(userId: string, raw: unknown) {
  const input = accountDeleteSchema.parse(raw);
  await checkPassword(userId, input.password);
  const db = getDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('pace.deleting_user_id', ${userId}, true)`);
    const [u] = await tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
    if (!u) throw new AppError(404, "NOT_FOUND", "계정을 찾을 수 없습니다.");
    return { deleted: true };
  });
}
