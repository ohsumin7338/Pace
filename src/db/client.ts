import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

// date 컬럼은 JS Date 로 변환하지 않고 'YYYY-MM-DD' 문자열 그대로 사용 (시간대 왜곡 방지)
pg.types.setTypeParser(1082, (v) => v);

type Db = ReturnType<typeof drizzle<typeof schema>>;
const g = globalThis as unknown as { __pacePool?: pg.Pool; __paceDb?: Db };

export class DatabaseConfigError extends Error {}

function createPool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new DatabaseConfigError("DATABASE_URL is not configured");
  const u = new URL(url);
  const isLocal = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(u.hostname);
  return new pg.Pool({
    connectionString: url,
    max: Number(process.env.PG_POOL_MAX ?? 5),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocal ? undefined : { rejectUnauthorized: true },
    application_name: "pace",
  });
}

export function getPool(): pg.Pool {
  if (!g.__pacePool) g.__pacePool = createPool();
  return g.__pacePool;
}

export function getDb(): Db {
  if (!g.__paceDb) g.__paceDb = drizzle(getPool(), { schema });
  return g.__paceDb;
}

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;
export { schema };
