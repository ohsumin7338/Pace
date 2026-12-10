import { sql } from "drizzle-orm";
import { getDb, getPool } from "@/db/client";

export function assertTestDb() {
  const u = new URL(process.env.DATABASE_URL ?? "");
  if (!["127.0.0.1", "localhost"].includes(u.hostname) || !/_(test|e2e)$/.test(u.pathname)) {
    throw new Error("Refusing to touch a non-test database");
  }
}

export async function truncateAll() {
  assertTestDb();
  await getDb().execute(
    sql`truncate table observation_rule_changes, daily_observations, observation_runs, idempotency_keys, task_completions, execution_logs, task_tags, tags, reviews, tasks, plan_revisions, plans, sessions, accounts, verifications, rate_limits, users restart identity cascade`,
  );
}

export async function count(table: string, where = "true"): Promise<number> {
  const { rows } = await getPool().query(`select count(*)::int as n from ${table} where ${where}`);
  return rows[0].n;
}

export const basePlan = {
  title: "테스트 계획",
  description: "설명",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  priority: "high" as const,
  successCriteria: "기준",
  estimatedMinutes: 600,
};
