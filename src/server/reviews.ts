import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { ReviewSnapshot as ReviewSnapshotT } from "@/db/schema";
import { reviewCreateSchema, reviewUpdateSchema, zUuid } from "@/lib/validation";
import { notFound } from "./errors";
import { getStats } from "./stats";

const { reviews, plans } = schema;
const nextPlans = alias(plans, "next_plans");

function reviewDto(r: typeof reviews.$inferSelect, planTitle: string, nextPlanTitle: string | null) {
  return {
    ...r,
    snapshot: r.snapshot as ReviewSnapshotT,
    snapshotAt: r.snapshotAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    planTitle,
    nextPlanTitle,
  };
}
export type ReviewDto = ReturnType<typeof reviewDto>;

function baseQuery() {
  return getDb()
    .select({ review: reviews, planTitle: plans.title, nextPlanTitle: nextPlans.title })
    .from(reviews)
    .innerJoin(plans, and(eq(plans.id, reviews.planId), eq(plans.userId, reviews.userId)))
    .leftJoin(nextPlans, and(eq(nextPlans.id, reviews.nextPlanId), eq(nextPlans.userId, reviews.userId)));
}

export async function listReviews(userId: string, filter: { planId?: string; limit?: number } = {}) {
  const q = baseQuery();
  const own = eq(reviews.userId, userId);
  const rows = await q
    .where(filter.planId ? and(own, eq(reviews.planId, zUuid.parse(filter.planId))) : own)
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(Math.min(filter.limit ?? 200, 500));
  return rows.map((r) => reviewDto(r.review, r.planTitle, r.nextPlanTitle));
}

export async function getReview(userId: string, id: string) {
  const [r] = await baseQuery().where(and(eq(reviews.id, id), eq(reviews.userId, userId)));
  if (!r) throw notFound("회고");
  return reviewDto(r.review, r.planTitle, r.nextPlanTitle);
}

/** 회고 저장: 저장 시점의 서버 집계를 snapshot 으로 함께 보존 (이후 실시간 집계와 구분) */
export async function createReview(userId: string, raw: unknown) {
  const input = reviewCreateSchema.parse(raw);
  const db = getDb();
  const id = await db.transaction(async (tx) => {
    // 인가: 남의 plan_id 로 회고를 만들면 404 (쓰기 전)
    const [p] = await tx.select().from(plans).where(and(eq(plans.id, input.planId), eq(plans.userId, userId))).for("share");
    if (!p) throw notFound("계획");
    const hasPeriod = Boolean(input.periodStart || input.periodEnd);
    const stats = await getStats(
      userId,
      { planId: p.id, from: input.periodStart, to: input.periodEnd },
      { db: tx },
    );
    const snapshot: ReviewSnapshotT = {
      schemaVersion: stats.schemaVersion,
      computedAt: stats.computedAt,
      today: stats.scope.today,
      scope: {
        planId: p.id,
        planTitle: p.title,
        from: stats.scope.from,
        to: stats.scope.to,
        description: stats.scope.description,
      },
      metrics: stats.metrics,
      taskIds: stats.taskIds,
    };
    const [r] = await tx
      .insert(reviews)
      .values({
        userId,
        planId: p.id,
        periodStart: hasPeriod ? (input.periodStart ?? p.startDate) : p.startDate,
        periodEnd: hasPeriod ? (input.periodEnd ?? p.endDate) : p.endDate,
        snapshot,
        snapshotAt: new Date(stats.computedAt),
        wentWell: input.wentWell,
        difficulties: input.difficulties,
        improvement: input.improvement,
      })
      .returning({ id: reviews.id });
    return r.id;
  });
  return getReview(userId, id);
}

/** 서술 항목만 수정 가능. 집계 스냅샷과 다음 계획 연결은 변경하지 않음 */
export async function updateReview(userId: string, id: string, raw: unknown) {
  const input = reviewUpdateSchema.parse(raw);
  const db = getDb();
  // 인가: 소유자 조건이 UPDATE 의 WHERE 에 함께 있어 남의 회고는 0행 → 404
  const [r] = await db
    .update(reviews)
    .set({ ...input, updatedAt: sql`now()` })
    .where(and(eq(reviews.id, id), eq(reviews.userId, userId)))
    .returning({ id: reviews.id });
  if (!r) throw notFound("회고");
  return getReview(userId, id);
}

/** 아직 다음 계획에 반영되지 않은 최근 개선점 */
export async function pendingImprovements(userId: string, limit = 5) {
  const rows = await baseQuery()
    .where(and(eq(reviews.userId, userId), sql`${reviews.nextPlanId} is null`))
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(limit);
  return rows.map((r) => reviewDto(r.review, r.planTitle, r.nextPlanTitle));
}
