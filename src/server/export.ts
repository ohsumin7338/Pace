import "server-only";
import { asc } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { SCHEMA_VERSION } from "./stats";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * 전체 데이터 내보내기 (단일 JSON). 접속 문자열·환경변수·비밀값은 포함하지 않습니다.
 * 한 번의 REPEATABLE READ 읽기 전용 트랜잭션으로 읽어 테이블 간 스냅샷이 일관됩니다.
 */
export async function exportAll() {
  const db = getDb();
  return db.transaction(
    async (tx) => {
      const [plans, revisions, tasks, tags, taskTags, logs, completions, reviews] = await Promise.all([
        tx.select().from(schema.plans).orderBy(asc(schema.plans.createdAt), asc(schema.plans.id)),
        tx.select().from(schema.planRevisions).orderBy(asc(schema.planRevisions.planId), asc(schema.planRevisions.revision)),
        tx.select().from(schema.tasks).orderBy(asc(schema.tasks.createdAt), asc(schema.tasks.id)),
        tx.select().from(schema.tags).orderBy(asc(schema.tags.name)),
        tx.select().from(schema.taskTags).orderBy(asc(schema.taskTags.taskId), asc(schema.taskTags.tagId)),
        tx.select().from(schema.executionLogs).orderBy(asc(schema.executionLogs.startedAt), asc(schema.executionLogs.id)),
        tx.select().from(schema.taskCompletions).orderBy(asc(schema.taskCompletions.taskId), asc(schema.taskCompletions.cycle)),
        tx.select().from(schema.reviews).orderBy(asc(schema.reviews.createdAt), asc(schema.reviews.id)),
      ]);
      return {
        format: "pace-export",
        schemaVersion: SCHEMA_VERSION,
        schemaContract: "contracts/pds-schema-v2.json",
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
        },
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
