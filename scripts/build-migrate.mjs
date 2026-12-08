// Vercel 운영 배포 빌드에서만 운영 DB 마이그레이션을 실행합니다.
// - 로컬 빌드·Preview 빌드에서는 아무것도 하지 않습니다(운영 DB 를 건드리지 않음).
// - 추가 전용 마이그레이션만 적용하며 초기화(--reset)는 하지 않습니다.
// - 연결 문자열은 Vercel 환경변수에서만 읽고 출력하지 않습니다.
import { migrate } from "./migrate.mjs";

if (process.env.VERCEL_ENV !== "production") {
  console.log("[build-migrate] skipped (not a Vercel production build)");
} else {
  // Neon 연동은 풀러를 거치지 않는 주소를 DATABASE_URL_UNPOOLED 로 제공합니다. DDL 은 직접 연결이 안전합니다.
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    console.error("[build-migrate] DATABASE_URL is not set for production");
    process.exit(1);
  }
  try {
    await migrate(url, { log: (m) => console.log(`[build-migrate] ${m}`) });
    console.log("[build-migrate] migrations up to date");
  } catch (e) {
    // 오류 메시지에 접속 정보가 섞이지 않도록 메시지만 출력
    console.error(`[build-migrate] failed: ${e.message}`);
    process.exit(1);
  }
}
