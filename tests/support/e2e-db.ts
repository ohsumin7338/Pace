import { config } from "dotenv";

// E2E 는 로컬 pace_t07_e2e DB 를 사용합니다. 접속 정보는 Git 에서 제외된 .env.test 에서 읽고,
// 데이터베이스 이름만 pace_t07_e2e 로 바꿉니다(코드에 비밀번호를 두지 않음).
export function e2eDatabaseUrl(): string {
  const parsed = config({ path: ".env.test", quiet: true, processEnv: {} }).parsed ?? {};
  const base = parsed.DATABASE_URL;
  if (!base) throw new Error(".env.test 에 DATABASE_URL 이 없습니다. npm run db:local 을 먼저 실행하세요.");
  const u = new URL(base);
  if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(u.hostname)) {
    throw new Error("E2E 는 로컬 DB 에서만 실행합니다.");
  }
  u.pathname = "/pace_t07_e2e";
  return u.toString();
}

export function e2eDatabasePassword(): string {
  return decodeURIComponent(new URL(e2eDatabaseUrl()).password);
}
