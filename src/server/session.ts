import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { AppError } from "./errors";

export type SessionUser = { id: string; email: string; name: string };
export type CurrentSession = { user: SessionUser; session: { id: string; expiresAt: Date; createdAt: Date } };

/**
 * 인증(누구인가): 요청 쿠키의 세션 토큰을 Better Auth 가 서명 검증 → sessions 테이블 조회 → 만료 확인.
 * 폐기(로그아웃·비밀번호 변경·계정 삭제)된 세션은 행이 없으므로 null.
 */
export async function readSession(h: Headers): Promise<CurrentSession | null> {
  const s = await getAuth().api.getSession({ headers: h, query: { disableCookieCache: true } });
  if (!s) return null;
  if (new Date(s.session.expiresAt).getTime() <= Date.now()) return null;
  return {
    user: { id: s.user.id, email: s.user.email, name: s.user.name },
    session: { id: s.session.id, expiresAt: new Date(s.session.expiresAt), createdAt: new Date(s.session.createdAt) },
  };
}

export const unauthenticated = () => new AppError(401, "UNAUTHENTICATED", "로그인이 필요합니다.");

/** API 용: 로그인하지 않았으면 401. 반환한 user id 만 소유자 판단에 쓴다. */
export async function requireApiUser(req: Request): Promise<SessionUser> {
  const s = await readSession(req.headers);
  if (!s) throw unauthenticated();
  return s.user;
}

/** 화면 용: 로그인하지 않았으면 로그인 화면으로 이동(자료를 그리기 전에 서버에서 판정). */
export async function requirePageUser(): Promise<SessionUser> {
  const s = await readSession(await headers());
  if (!s) redirect("/login");
  return s.user;
}

export async function requirePageSession(): Promise<CurrentSession> {
  const s = await readSession(await headers());
  if (!s) redirect("/login");
  return s;
}
