import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { getPool } from "@/db/client";

/*
 * 인증 구현: Better Auth (라이브러리) + PostgreSQL 서버 세션
 * - 비밀번호: Better Auth 기본 scrypt (node:crypto, 계정마다 16바이트 무작위 솔트) — 직접 구현하지 않음
 * - 세션: sessions 테이블 행 + HttpOnly 쿠키. 24시간 고정 만료(자동 연장 없음), 쿠키 캐시 미사용
 *   → 로그아웃·비밀번호 변경·계정 삭제로 행이 지워지면 다음 요청부터 즉시 401
 * - 비밀키: BETTER_AUTH_SECRET (서버 환경변수 전용)
 */

export const SESSION_TTL_SECONDS = 60 * 60 * 24;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

function secret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("BETTER_AUTH_SECRET is not configured (32+ chars)");
  return s;
}

function createAuth() {
  const prod = process.env.NODE_ENV === "production";
  const rateLimitOff = process.env.PACE_AUTH_RATE_LIMIT === "off";
  return betterAuth({
    appName: "PACE",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: secret(),
    database: getPool(),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      autoSignIn: true,
      requireEmailVerification: false,
    },
    user: {
      modelName: "users",
      fields: { emailVerified: "email_verified", createdAt: "created_at", updatedAt: "updated_at" },
    },
    session: {
      modelName: "sessions",
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      expiresIn: SESSION_TTL_SECONDS,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    account: {
      modelName: "accounts",
      fields: {
        userId: "user_id",
        accountId: "account_id",
        providerId: "provider_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "verifications",
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
    },
    rateLimit: {
      enabled: !rateLimitOff,
      storage: "database",
      modelName: "rate_limits",
      fields: { lastRequest: "last_request" },
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/change-password": { window: 60, max: 5 },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: { ...user, email: String(user.email).trim().toLowerCase(), name: String(user.name).trim() },
          }),
        },
      },
    },
    advanced: {
      cookiePrefix: "pace",
      useSecureCookies: prod,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
    },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;
const g = globalThis as unknown as { __paceAuth?: Auth };

/** 지연 생성: 빌드 시점에 DB·비밀키가 없어도 모듈을 불러올 수 있게 함 */
export function getAuth(): Auth {
  if (!g.__paceAuth) g.__paceAuth = createAuth();
  return g.__paceAuth;
}
