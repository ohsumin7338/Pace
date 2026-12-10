import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { MetricGrid } from "@/components/metrics";
import { ReviewForm } from "@/components/reviews/ReviewForm";
import { EmptyState, LoadingBlock, PageHeader, ScopeNote } from "@/components/ui/page";
import { zUuid } from "@/lib/validation";
import { flatParams, orNotFound, type SP } from "@/server/page-utils";
import { getStats } from "@/server/stats";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "회고 작성" };

export default function NewReviewPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="회고 작성" back={{ href: "/see", label: "회고·분석" }} description="저장하는 순간의 서버 집계가 회고 스냅샷으로 함께 보존됩니다." />
      <Suspense fallback={<LoadingBlock />}>
        <New searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function New({ searchParams }: { searchParams: SP }) {
  const user = await requirePageUser();
  await connection();
  const sp = await flatParams(searchParams);
  if (!sp.planId) return <EmptyState title="회고할 계획을 먼저 선택하세요" action={<Link href="/plans" className="btn-primary btn-sm">계획 목록</Link>} />;
  const stats = await orNotFound(() => getStats(user.id, { planId: zUuid.parse(sp.planId), from: sp.from, to: sp.to }));
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-2">
        <h2 className="section-title">{stats.scope.planTitle} — 현재 집계</h2>
        <ScopeNote conditions={stats.scope.conditions} />
        <MetricGrid m={stats.metrics} scope={stats.scope} />
      </div>
      <div className="lg:col-span-3">
        <ReviewForm planId={stats.scope.planId!} from={stats.scope.from} to={stats.scope.to} />
      </div>
    </div>
  );
}
