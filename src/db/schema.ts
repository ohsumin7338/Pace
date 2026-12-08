// Drizzle 스키마 — migrations/0001_init.sql 과 1:1 대응 (DB 구조의 원본은 SQL migration).
// 계약서(contracts/pds-schema-v2.json)와의 일치는 tests/integration/contract.test.ts 가 검증합니다.
import { sql } from "drizzle-orm";
import {
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  priority: text("priority").$type<Priority>().notNull(),
  successCriteria: text("success_criteria").notNull(),
  estimatedMinutes: integer("estimated_minutes").notNull(),
  status: text("status").$type<PlanStatus>().notNull().default("active"),
  currentRevision: integer("current_revision").notNull().default(1),
  carriedImprovement: text("carried_improvement"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const planRevisions = pgTable("plan_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").notNull().references(() => plans.id),
  revision: integer("revision").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  priority: text("priority").$type<Priority>().notNull(),
  successCriteria: text("success_criteria").notNull(),
  estimatedMinutes: integer("estimated_minutes").notNull(),
  status: text("status").$type<PlanStatus>().notNull(),
  changedFields: text("changed_fields").array().notNull().default(sql`'{}'`),
  changeNote: text("change_note"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").notNull().references(() => plans.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  dueDate: date("due_date", { mode: "string" }),
  priority: text("priority").$type<Priority>().notNull(),
  estimatedMinutes: integer("estimated_minutes").notNull(),
  status: text("status").$type<TaskStatus>().notNull().default("todo"),
  completionCycle: integer("completion_cycle").notNull().default(0),
  version: integer("version").notNull().default(1),
  completedAt: ts("completed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  deletedAt: ts("deleted_at"),
});

export const taskTags = pgTable(
  "task_tags",
  {
    taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id").notNull().references(() => tags.id),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.tagId] })],
);

export const executionLogs = pgTable("execution_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  startedAt: ts("started_at").notNull(),
  endedAt: ts("ended_at"),
  breakMinutes: integer("break_minutes").notNull().default(0),
  // DB 생성 컬럼 (읽기 전용)
  actualMinutes: integer("actual_minutes").generatedAlwaysAs(
    sql`CASE WHEN ended_at IS NULL THEN NULL ELSE (floor(extract(epoch FROM (ended_at - started_at)) / 60))::integer - break_minutes END`,
  ),
  blockerReason: text("blocker_reason"),
  memo: text("memo").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  deletedAt: ts("deleted_at"),
});

export const taskCompletions = pgTable("task_completions", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  cycle: integer("cycle").notNull(),
  completedAt: ts("completed_at").notNull().defaultNow(),
  revokedAt: ts("revoked_at"),
  idempotencyKey: text("idempotency_key"),
  executionLogId: uuid("execution_log_id").references(() => executionLogs.id),
});

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    statusCode: integer("status_code").notNull(),
    response: jsonb("response").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.scope, t.key] })],
);

export const reviews = pgTable("reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").notNull().references(() => plans.id),
  periodStart: date("period_start", { mode: "string" }).notNull(),
  periodEnd: date("period_end", { mode: "string" }).notNull(),
  snapshot: jsonb("snapshot").$type<ReviewSnapshot>().notNull(),
  snapshotAt: ts("snapshot_at").notNull().defaultNow(),
  wentWell: text("went_well").notNull(),
  difficulties: text("difficulties").notNull(),
  improvement: text("improvement").notNull(),
  nextPlanId: uuid("next_plan_id").references(() => plans.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type Priority = "high" | "medium" | "low";
export type PlanStatus = "active" | "completed" | "archived";
export type TaskStatus = "todo" | "in_progress" | "done";

export type ReviewSnapshot = {
  schemaVersion: string;
  computedAt: string;
  today: string;
  scope: { planId: string | null; planTitle: string | null; from: string | null; to: string | null; description: string };
  metrics: {
    plannedCount: number;
    completedCount: number;
    delayedCount: number;
    blockedCount: number;
    completionRate: number;
    estimatedMinutes: number;
    actualMinutes: number;
    diffMinutes: number;
  };
  taskIds: string[];
};
