import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { getDb, schema, type DbOrTx } from "@/db/client";
import { planCreateSchema, planUpdateSchema } from "@/lib/validation";
import { AppError, conflict, notFound } from "./errors";

const { plans, planRevisions, reviews } = schema;

export const PLAN_FIELDS = [
  "title",
  "description",
  "startDate",
  "endDate",
  "priority",
  "successCriteria",
  "estimatedMinutes",
  "status",
] as const;
export type PlanField = (typeof PLAN_FIELDS)[number];
export const PLAN_FIELD_LABEL: Record<PlanField, string> = {
  title: "계획명",
  description: "설명",
  startDate: "시작일",
  endDate: "종료일",
  priority: "우선순위",
  successCriteria: "성공 기준",
  estimatedMinutes: "예상 시간",
  status: "상태",
};

type PlanRow = typeof plans.$inferSelect;
type RevisionRow = typeof planRevisions.$inferSelect;

export function planDto(p: PlanRow) {
  return { ...p, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString() };
}
export type PlanDto = ReturnType<typeof planDto>;

export function revisionDto(r: RevisionRow) {
  return { ...r, createdAt: r.createdAt.toISOString() };
}
export type RevisionDto = ReturnType<typeof revisionDto>;

export async function listPlans(userId: string, db: DbOrTx = getDb()) {
  const rows = await db
    .select({
      plan: plans,
      // 상관 서브쿼리: 바깥 plans 행을 명시적으로 한정("plans"."id")해야 t.id 로 잘못 해석되지 않음
      taskCount: sql<number>`(select count(*)::int from tasks t where t.plan_id = "plans"."id" and t.user_id = "plans"."user_id" and t.deleted_at is null)`,
      doneCount: sql<number>`(select count(*)::int from tasks t where t.plan_id = "plans"."id" and t.user_id = "plans"."user_id" and t.deleted_at is null and t.status = 'done')`,
    })
    .from(plans)
    .where(eq(plans.userId, userId))
    .orderBy(
      sql`case ${plans.status} when 'active' then 0 when 'completed' then 1 else 2 end`,
      desc(plans.startDate),
      asc(plans.id),
    );
  return rows.map((r) => ({ ...planDto(r.plan), taskCount: r.taskCount, doneCount: r.doneCount }));
}

export async function getPlan(userId: string, id: string, db: DbOrTx = getDb()) {
  // 인가: 소유자가 아니면 존재 여부를 드러내지 않고 404
  const [p] = await db.select().from(plans).where(and(eq(plans.id, id), eq(plans.userId, userId)));
  if (!p) throw notFound("계획");
  const revs = await db
    .select()
    .from(planRevisions)
    .where(and(eq(planRevisions.planId, id), eq(planRevisions.userId, userId)))
    .orderBy(asc(planRevisions.revision));
  const [sourceReview] = await db
    .select({ id: reviews.id, planId: reviews.planId, improvement: reviews.improvement, planTitle: plans.title, createdAt: reviews.createdAt })
    .from(reviews)
    .innerJoin(plans, eq(plans.id, reviews.planId))
    .where(and(eq(reviews.nextPlanId, id), eq(reviews.userId, userId)));
  return {
    plan: planDto(p),
    revisions: revs.map(revisionDto),
    sourceReview: sourceReview ? { ...sourceReview, createdAt: sourceReview.createdAt.toISOString() } : null,
  };
}

export async function createPlan(userId: string, raw: unknown) {
  const input = planCreateSchema.parse(raw);
  const db = getDb();
  return db.transaction(async (tx) => {
    let carried: string | null = null;
    if (input.fromReviewId) {
      const [rv] = await tx
        .select()
        .from(reviews)
        .where(and(eq(reviews.id, input.fromReviewId), eq(reviews.userId, userId)))
        .for("update");
      if (!rv) throw notFound("회고");
      if (rv.nextPlanId) throw conflict("REVIEW_ALREADY_LINKED", "이 회고의 개선점은 이미 다른 계획에 반영되었습니다.", { nextPlanId: rv.nextPlanId });
      carried = rv.improvement;
    }
    const [p] = await tx
      .insert(plans)
      .values({
        userId,
        title: input.title,
        description: input.description,
        startDate: input.startDate,
        endDate: input.endDate,
        priority: input.priority,
        successCriteria: input.successCriteria,
        estimatedMinutes: input.estimatedMinutes,
        carriedImprovement: carried,
      })
      .returning();
    await tx.insert(planRevisions).values({
      userId,
      planId: p.id,
      revision: 1,
      title: p.title,
      description: p.description,
      startDate: p.startDate,
      endDate: p.endDate,
      priority: p.priority,
      successCriteria: p.successCriteria,
      estimatedMinutes: p.estimatedMinutes,
      status: p.status,
      changedFields: [],
      changeNote: input.fromReviewId ? "회고 개선점 반영으로 생성" : null,
      createdAt: p.createdAt,
    });
    if (input.fromReviewId) {
      await tx
        .update(reviews)
        .set({ nextPlanId: p.id, updatedAt: sql`now()` })
        .where(and(eq(reviews.id, input.fromReviewId), eq(reviews.userId, userId), isNull(reviews.nextPlanId)));
    }
    return planDto(p);
  });
}

export async function updatePlan(userId: string, id: string, raw: unknown) {
  const input: z.infer<typeof planUpdateSchema> = planUpdateSchema.parse(raw);
  const db = getDb();
  return db.transaction(async (tx) => {
    // 인가: 소유권 확인을 쓰기보다 먼저, 같은 트랜잭션에서 행 잠금과 함께 수행
    const [cur] = await tx.select().from(plans).where(and(eq(plans.id, id), eq(plans.userId, userId))).for("update");
    if (!cur) throw notFound("계획");
    if (cur.currentRevision !== input.expectedRevision) {
      throw conflict("STALE_REVISION", "다른 곳에서 계획이 먼저 수정되었습니다. 새로고침 후 다시 시도하세요.", {
        currentRevision: cur.currentRevision,
      });
    }
    const next = { ...cur };
    const changed: PlanField[] = [];
    for (const f of PLAN_FIELDS) {
      const v = input[f];
      if (v !== undefined && v !== cur[f]) {
        (next as Record<string, unknown>)[f] = v;
        changed.push(f);
      }
    }
    if (changed.length === 0) throw new AppError(400, "NO_CHANGES", "변경된 항목이 없습니다.");
    if (next.endDate < next.startDate) throw new AppError(400, "VALIDATION_ERROR", "종료일은 시작일 이후여야 합니다.");
    const revision = cur.currentRevision + 1;
    const [p] = await tx
      .update(plans)
      .set({
        title: next.title,
        description: next.description,
        startDate: next.startDate,
        endDate: next.endDate,
        priority: next.priority,
        successCriteria: next.successCriteria,
        estimatedMinutes: next.estimatedMinutes,
        status: next.status,
        currentRevision: revision,
        updatedAt: sql`now()`,
      })
      .where(and(eq(plans.id, id), eq(plans.userId, userId), eq(plans.currentRevision, cur.currentRevision)))
      .returning();
    await tx.insert(planRevisions).values({
      userId,
      planId: id,
      revision,
      title: p.title,
      description: p.description,
      startDate: p.startDate,
      endDate: p.endDate,
      priority: p.priority,
      successCriteria: p.successCriteria,
      estimatedMinutes: p.estimatedMinutes,
      status: p.status,
      changedFields: changed,
      changeNote: input.changeNote || null,
      createdAt: p.updatedAt,
    });
    return { plan: planDto(p), revision, changedFields: changed };
  });
}

export async function listRevisions(userId: string, id: string) {
  const db = getDb();
  const [p] = await db.select({ id: plans.id }).from(plans).where(and(eq(plans.id, id), eq(plans.userId, userId)));
  if (!p) throw notFound("계획");
  const revs = await db
    .select()
    .from(planRevisions)
    .where(and(eq(planRevisions.planId, id), eq(planRevisions.userId, userId)))
    .orderBy(asc(planRevisions.revision));
  return revs.map(revisionDto);
}
