// SQL migration runner. migrations/*.sql 을 파일명 순서대로 한 번씩, 각 파일을 하나의 트랜잭션으로 적용합니다.
// 사용법: node scripts/migrate.mjs            (DATABASE_URL 사용)
//         node scripts/migrate.mjs --reset    (테스트 DB 전용: public 스키마를 비우고 다시 적용)
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { config } from "dotenv";

const dir = path.join(process.cwd(), "migrations");

export async function migrate(connectionString, { reset = false, log = console.log } = {}) {
  const u = new URL(connectionString);
  if (reset) {
    // 운영 DB 보호: 로컬 호스트의 *_test / *_e2e 데이터베이스에서만 초기화 허용
    const db = u.pathname.slice(1);
    const local = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(u.hostname);
    if (!local || !/_(test|e2e)$/.test(db)) {
      throw new Error(`--reset is only allowed for local *_test/*_e2e databases (got ${u.hostname}/${db})`);
    }
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  // 동시에 두 배포가 빌드되어도 마이그레이션은 한 번에 하나만 실행
  await client.query("SELECT pg_advisory_lock(7238001)");
  try {
    if (reset) {
      await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    }
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const files = fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    const { rows } = await client.query("SELECT name FROM schema_migrations");
    const done = new Set(rows.map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = fs.readFileSync(path.join(dir, f), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
        await client.query("COMMIT");
        log(`applied ${f}`);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`migration ${f} failed: ${e.message}`);
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(7238001)").catch(() => {});
    await client.end();
  }
}

// 직접 실행할 때만 CLI 동작 (build-migrate.mjs 처럼 이름이 "migrate.mjs" 로 끝나는 다른 스크립트가 import 할 때는 실행 안 함)
if (process.argv[1] && path.basename(process.argv[1]) === "migrate.mjs") {
  config({ path: process.env.DOTENV_PATH ?? ".env.local", quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  const reset = process.argv.includes("--reset");
  migrate(url, { reset })
    .then(() => console.log("migrations up to date"))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
