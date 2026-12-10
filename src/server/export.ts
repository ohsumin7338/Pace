import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { SCHEMA_VERSION } from "./stats";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * 본인 데이터 전체 내보내기 (단일 JSON). 범위는 서버가 세션에서 확인한 userId 로만 정한다.
 * 비밀번호·해시·세션·토큰·접속 문자열·환경변수·다른 사용자 데이터는 포함하지 않는다.
 * 한 번의 REPEATABLE READ 읽기 전용 트랜잭션으로 읽어 테이블 간 스냅샷이 일관된다.
 */
export async function exportAll(userId: string) {
  const db = getDb();
  return db.transaction(
    async (tx) => {
      const [userRows, plans, revisions, tasks, tags, taskTags, logs, completions, reviews, runs, days, ruleChanges] = await Promise.all([
        tx
          .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, createdAt: schema.users.createdAt })
          .from(schema.users)
          .where(eq(schema.users.id, userId)),
        tx.select().from(schema.plans).where(eq(schema.plans.userId, userId)).orderBy(asc(schema.plans.createdAt), asc(schema.plans.id)),
        tx
          .select()
          .from(schema.planRevisions)
          .where(eq(schema.planRevisions.userId, userId))
          .orderBy(asc(schema.planRevisions.planId), asc(schema.planRevisions.revision)),
        tx.select().from(schema.tasks).where(eq(schema.tasks.userId, userId)).orderBy(asc(schema.tasks.createdAt), asc(schema.tasks.id)),
        tx.select().from(schema.tags).where(eq(schema.tags.userId, userId)).orderBy(asc(schema.tags.name)),
        tx
          .select()
          .from(schema.taskTags)
          .where(eq(schema.taskTags.userId, userId))
          .orderBy(asc(schema.taskTags.taskId), asc(schema.taskTags.tagId)),
        tx
          .select()
          .from(schema.executionLogs)
          .where(eq(schema.executionLogs.userId, userId))
          .orderBy(asc(schema.executionLogs.startedAt), asc(schema.executionLogs.id)),
        tx
          .select()
          .from(schema.taskCompletions)
          .where(eq(schema.taskCompletions.userId, userId))
          .orderBy(asc(schema.taskCompletions.taskId), asc(schema.taskCompletions.cycle)),
        tx.select().from(schema.reviews).where(eq(schema.reviews.userId, userId)).orderBy(asc(schema.reviews.createdAt), asc(schema.reviews.id)),
        tx
          .select()
          .from(schema.observationRuns)
          .where(eq(schema.observationRuns.userId, userId))
          .orderBy(asc(schema.observationRuns.startedAt)),
        tx
          .select()
          .from(schema.dailyObservations)
          .where(eq(schema.dailyObservations.userId, userId))
          .orderBy(asc(schema.dailyObservations.runId), asc(schema.dailyObservations.dayNumber)),
        tx
          .select()
          .from(schema.observationRuleChanges)
          .where(eq(schema.observationRuleChanges.userId, userId))
          .orderBy(asc(schema.observationRuleChanges.changedAt)),
      ]);
      const u = userRows[0];
      return {
        format: "pace-export",
        scope: "본인 계정 데이터만 포함 (비밀번호·해시·세션·토큰·비밀키 제외)",
        account: u ? { id: u.id, name: u.name, email: u.email, created_at: iso(u.createdAt) } : null,
        schemaVersion: SCHEMA_VERSION,
        schemaContract: "contracts/pds-schema-v3.json",
        exportedAt: new Date().toISOString(),
        timezone: { storage: "UTC (timestamptz)", display: "Asia/Seoul", dateColumns: "date (Asia/Seoul calendar day)" },
        units: { estimated_minutes: "minute (integer)", actual_minutes: "minute (integer, floor((ended_at-started_at)/60s) - break_minutes)" },
        notes: [
          "deleted_at 이 있는 할 일·실행 기록은 삭제(soft delete)된 기록이며 is_deleted=true 로 구분됩니다. 회고 집계에서는 제외됩니다.",
          "plan_revisions.revision = 1 은 최초 계획입니다.",
          "reviews.snapshot 은 회고 저장 시점의 집계이며 현재 실시간 집계와 다를 수 있습니다.",
          "reviews.next_plan_id 는 회고 개선점이 반영된 다음 계획입니다.",
        ],
        counts: {
          plans: plans.length,
          plan_revisions: revisions.length,
          tasks: tasks.length,
          tasks_deleted: tasks.filter((t) => t.deletedAt).length,
          tags: tags.length,
          task_tags: taskTags.length,
          execution_logs: logs.length,
          execution_logs_deleted: logs.filter((l) => l.deletedAt).length,
          task_completions: completions.length,
          reviews: reviews.length,
          observation_runs: runs.length,
          daily_observations: days.length,
          observation_rule_changes: ruleChanges.length,
        },
        data: {
          plans: plans.map((p) => ({
            id: p.id,
            title: p.title,
            description: p.description,
            start_date: p.startDate,
            end_date: p.endDate,
            priority: p.priority,
            success_criteria: p.successCriteria,
            estimated_minutes: p.estimatedMinutes,
            status: p.status,
            current_revision: p.currentRevision,
            carried_improvement: p.carriedImprovement,
            created_at: iso(p.createdAt),
            updated_at: iso(p.updatedAt),
          })),
          plan_revisions: revisions.map((r) => ({
            id: r.id,
            plan_id: r.planId,
            revision: r.revision,
            is_original: r.revision === 1,
            title: r.title,
            description: r.description,
            start_date: r.startDate,
            end_date: r.endDate,
            priority: r.priority,
            success_criteria: r.successCriteria,
            estimated_minutes: r.estimatedMinutes,
            status: r.status,
            changed_fields: r.changedFields,
            change_note: r.changeNote,
            created_at: iso(r.createdAt),
          })),
          tasks: tasks.map((t) => ({
            id: t.id,
            plan_id: t.planId,
            title: t.title,
            description: t.description,
            due_date: t.dueDate,
            priority: t.priority,
            estimated_minutes: t.estimatedMinutes,
            status: t.status,
            completion_cycle: t.completionCycle,
            version: t.version,
            completed_at: iso(t.completedAt),
            created_at: iso(t.createdAt),
            updated_at: iso(t.updatedAt),
            deleted_at: iso(t.deletedAt),
            is_deleted: t.deletedAt !== null,
          })),
          tags: tags.map((t) => ({ id: t.id, name: t.name, created_at: iso(t.createdAt) })),
          task_tags: taskTags.map((t) => ({ task_id: t.taskId, tag_id: t.tagId })),
          execution_logs: logs.map((l) => ({
            id: l.id,
            task_id: l.taskId,
            started_at: iso(l.startedAt),
            ended_at: iso(l.endedAt),
            break_minutes: l.breakMinutes,
            actual_minutes: l.actualMinutes,
            blocker_reason: l.blockerReason,
            memo: l.memo,
            created_at: iso(l.createdAt),
            updated_at: iso(l.updatedAt),
            deleted_at: iso(l.deletedAt),
            is_deleted: l.deletedAt !== null,
          })),
          task_completions: completions.map((c) => ({
            id: c.id,
            task_id: c.taskId,
            cycle: c.cycle,
            completed_at: iso(c.completedAt),
            revoked_at: iso(c.revokedAt),
            is_active: c.revokedAt === null,
            execution_log_id: c.executionLogId,
          })),
          reviews: reviews.map((r) => ({
            id: r.id,
            plan_id: r.planId,
            period_start: r.periodStart,
            period_end: r.periodEnd,
            snapshot: r.snapshot,
            snapshot_at: iso(r.snapshotAt),
            went_well: r.wentWell,
            difficulties: r.difficulties,
            improvement: r.improvement,
            next_plan_id: r.nextPlanId,
            created_at: iso(r.createdAt),
            updated_at: iso(r.updatedAt),
          })),
          observation_runs: runs.map((r) => ({
            id: r.id,
            question: r.question,
            metric_name: r.metricName,
            unit: r.unit,
            metric_formula: r.metricFormula,
            missing_policy: r.missingPolicy,
            duplicate_policy: r.duplicatePolicy,
            outlier_policy: r.outlierPolicy,
            rounding_policy: r.roundingPolicy,
            week_start_day: r.weekStartDay,
            timezone: r.timezone,
            rule_before: r.ruleBefore,
            rule_after: r.ruleAfter,
            after_max_ratio: r.afterMaxRatio === null ? null : Number(r.afterMaxRatio),
            status: r.status,
            started_at: iso(r.startedAt),
            start_date: r.startDate,
          })),
          daily_observations: days.map((d) => ({
            id: d.id,
            run_id: d.runId,
            day_number: d.dayNumber,
            observed_date: d.observedDate,
            rule_version: d.ruleVersion,
            available_minutes: d.availableMinutes,
            planned_minutes: d.plannedMinutes,
            plan_snapshot: d.planSnapshot,
            source_task_ids: d.sourceTaskIds,
            status: d.status,
            actual_minutes: d.actualMinutes,
            metric_value: d.metricValue,
            source_execution_log_ids: d.sourceExecutionLogIds,
            actual_snapshot: d.actualSnapshot,
            confirmed_no_work: d.confirmedNoWork,
            notes: d.notes,
            planned_at: iso(d.plannedAt),
            recorded_at: iso(d.recordedAt),
          })),
          observation_rule_changes: ruleChanges.map((c) => ({
            id: c.id,
            run_id: c.runId,
            before_rule: c.beforeRule,
            after_rule: c.afterRule,
            reason: c.reason,
            day1_record_id: c.day1RecordId,
            day2_record_id: c.day2RecordId,
            changed_at: iso(c.changedAt),
          })),
        },
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
