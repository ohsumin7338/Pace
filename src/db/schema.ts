// Drizzle 스키마 — migrations/0001_init.sql + 0002_auth_ownership.sql 과 1:1 대응 (DB 구조의 원본은 SQL migration).
// 계약서(contracts/pds-schema-v3.json, T06 v2 는 보존)와의 일치는 tests/integration/contract.test.ts 가 검증합니다.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
/** 소유자: 서버가 세션에서 꺼낸 사용자 ID 만 넣는다 */
const owner = () => text("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

// ---------------------------------------------------------------- 인증 (Better Auth 가 읽고 씀)
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  token: text("token").notNull(),
  expiresAt: ts("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  // 이메일·비밀번호 계정은 password(scrypt 해시)만 사용. 나머지는 Better Auth 외부 로그인용 열로 비어 있음
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Better Auth 내부용(이메일 인증·재설정 토큰 저장소). 현재 기능에서는 쓰지 않지만 라이브러리 스키마 일부 */
export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** 로그인·가입·비밀번호 변경 요청 횟수 제한 (서버리스에서도 공유되도록 DB 저장) */
export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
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
  userId: owner(),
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
  userId: owner(),
  name: text("name").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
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
    userId: owner(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.tagId] })],
);

export const executionLogs = pgTable("execution_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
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
  userId: owner(),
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
    userId: owner(),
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
  userId: owner(),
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

// ---------------------------------------------------------------- 5일 관찰 LAB
export const observationRuns = pgTable("observation_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  question: text("question").notNull(),
  metricName: text("metric_name").notNull(),
  unit: text("unit").notNull(),
  metricFormula: text("metric_formula").notNull(),
  missingPolicy: text("missing_policy").notNull(),
  duplicatePolicy: text("duplicate_policy").notNull(),
  outlierPolicy: text("outlier_policy").notNull(),
  roundingPolicy: text("rounding_policy").notNull(),
  weekStartDay: text("week_start_day").notNull(),
  timezone: text("timezone").notNull(),
  ruleBefore: text("rule_before").notNull(),
  ruleAfter: text("rule_after").notNull(),
  afterMaxRatio: numeric("after_max_ratio", { precision: 3, scale: 2 }),
  status: text("status").$type<"active" | "completed">().notNull().default("active"),
  startedAt: ts("started_at").notNull().defaultNow(),
  startDate: date("start_date", { mode: "string" }).notNull(),
});

export type PlanSnapshotItem = { taskId: string; title: string; planTitle: string; estimatedMinutes: number };
export type ActualSnapshotItem = { logId: string; taskId: string; startedAt: string; endedAt: string; actualMinutes: number };

export const dailyObservations = pgTable("daily_observations", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull(),
  userId: owner(),
  dayNumber: integer("day_number").notNull(),
  observedDate: date("observed_date", { mode: "string" }).notNull(),
  ruleVersion: integer("rule_version").notNull(),
  availableMinutes: integer("available_minutes").notNull(),
  plannedMinutes: integer("planned_minutes").notNull(),
  planSnapshot: jsonb("plan_snapshot").$type<PlanSnapshotItem[]>().notNull(),
  sourceTaskIds: uuid("source_task_ids").array().notNull(),
  status: text("status").$type<"planned" | "recorded" | "missed">().notNull().default("planned"),
  actualMinutes: integer("actual_minutes"),
  metricValue: integer("metric_value"),
  sourceExecutionLogIds: uuid("source_execution_log_ids").array(),
  actualSnapshot: jsonb("actual_snapshot").$type<ActualSnapshotItem[]>(),
  confirmedNoWork: boolean("confirmed_no_work").notNull().default(false),
  notes: text("notes").notNull().default(""),
  plannedAt: ts("planned_at").notNull().defaultNow(),
  recordedAt: ts("recorded_at"),
});

export const observationRuleChanges = pgTable("observation_rule_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull(),
  userId: owner(),
  beforeRule: text("before_rule").notNull(),
  afterRule: text("after_rule").notNull(),
  reason: text("reason").notNull(),
  day1RecordId: uuid("day1_record_id").notNull(),
  day2RecordId: uuid("day2_record_id").notNull(),
  changedAt: ts("changed_at").notNull().defaultNow(),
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
