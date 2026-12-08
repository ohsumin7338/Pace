import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { desc, eq, sql } from "drizzle-orm";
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
    .innerJoin(plans, eq(plans.id, reviews.planId))
    .leftJoin(nextPlans, eq(nextPlans.id, reviews.nextPlanId));
}

export async function listReviews(filter: { planId?: string; limit?: number } = {}) {
  const q = baseQuery();
  const rows = await (filter.planId ? q.where(eq(reviews.planId, zUuid.parse(filter.planId))) : q)
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(Math.min(filter.limit ?? 200, 500));
  return rows.map((r) => reviewDto(r.review, r.planTitle, r.nextPlanTitle));
}

export async function getReview(id: string) {
  const [r] = await baseQuery().where(eq(reviews.id, id));
  if (!r) throw notFound("회고");
  return reviewDto(r.review, r.planTitle, r.nextPlanTitle);
}

/** 회고 저장: 저장 시점의 서버 집계를 snapshot 으로 함께 보존 (이후 실시간 집계와 구분) */
export async function createReview(raw: unknown) {
  const input = reviewCreateSchema.parse(raw);
  const db = getDb();
  const id = await db.transaction(async (tx) => {
    const [p] = await tx.select().from(plans).where(eq(plans.id, input.planId)).for("share");
    if (!p) throw notFound("계획");
    const hasPeriod = Boolean(input.periodStart || input.periodEnd);
    const stats = await getStats(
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
  return getReview(id);
}

/** 서술 항목만 수정 가능. 집계 스냅샷과 다음 계획 연결은 변경하지 않음 */
export async function updateReview(id: string, raw: unknown) {
  const input = reviewUpdateSchema.parse(raw);
  const db = getDb();
  const [r] = await db
    .update(reviews)
    .set({ ...input, updatedAt: sql`now()` })
    .where(eq(reviews.id, id))
    .returning({ id: reviews.id });
  if (!r) throw notFound("회고");
  return getReview(id);
}

/** 아직 다음 계획에 반영되지 않은 최근 개선점 */
export async function pendingImprovements(limit = 5) {
  const rows = await baseQuery()
    .where(sql`${reviews.nextPlanId} is null`)
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(limit);
  return rows.map((r) => reviewDto(r.review, r.planTitle, r.nextPlanTitle));
}
