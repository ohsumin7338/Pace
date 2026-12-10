// 로컬 개발 DB(pace_t07_dev) 초기화 — 로컬 호스트 + pace_t07_dev 이름일 때만 동작
import pg from "pg";
import { config } from "dotenv";
import { migrate } from "./migrate.mjs";
config({ path: ".env.local", quiet: true });
const u = new URL(process.env.DATABASE_URL);
if (!["127.0.0.1", "localhost"].includes(u.hostname) || u.pathname !== "/pace_t07_dev") {
  console.error("reset-dev refuses to run on", u.hostname + u.pathname);
  process.exit(1);
}
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
await c.end();
await migrate(process.env.DATABASE_URL);
console.log("pace_t07_dev reset");
