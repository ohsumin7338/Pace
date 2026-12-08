import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { handler } from "@/server/http";

export const GET = handler(async () => {
  const started = Date.now();
  await getDb().execute(sql`select 1`);
  return { ok: true, db: "connected", latencyMs: Date.now() - started };
});
