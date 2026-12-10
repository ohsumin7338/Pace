import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { History, Plus } from "lucide-react";
import { PlanStatusBadge, PriorityBadge } from "@/components/ui/badges";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/page";
import { formatDate, formatMinutes } from "@/lib/time";
import { listPlans } from "@/server/plans";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "계획" };

export default function PlansPage() {
  return (
    <>
      <PageHeader
        title="계획"
        description="최초 계획과 모든 수정 이력을 보존합니다."
        actions={<Link href="/plans/new" className="btn-primary"><Plus className="size-4" aria-hidden /> 계획 추가</Link>}
      />
      <Suspense fallback={<LoadingBlock />}>
        <PlanList />
      </Suspense>
    </>
  );
}

async function PlanList() {
  const user = await requirePageUser();
  await connection();
  const plans = await listPlans(user.id);
  if (plans.length === 0)
    return (
      <EmptyState
        title="등록된 계획이 없습니다"
        description="실제로 진행 중인 학습·프로젝트·업무 계획을 등록하세요. 기간, 우선순위, 성공 기준, 예상 시간이 함께 저장됩니다."
        action={<Link href="/plans/new" className="btn-primary btn-sm"><Plus className="size-3.5" aria-hidden /> 첫 계획 추가</Link>}
      />
    );
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {plans.map((p) => (
        <li key={p.id}>
          <Link href={`/plans/${p.id}`} className="card block p-4 transition-colors hover:border-primary/40" data-testid="plan-card">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">{p.title}</h2>
              <PlanStatusBadge value={p.status} />
            </div>
            {p.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{p.description}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted sm:grid-cols-4">
              <div><dt className="sr-only">기간</dt><dd className="num">{formatDate(p.startDate)} ~ {formatDate(p.endDate)}</dd></div>
              <div><dt className="sr-only">예상 시간</dt><dd>예상 {formatMinutes(p.estimatedMinutes)}</dd></div>
              <div><dt className="sr-only">할 일</dt><dd className="num">할 일 {p.doneCount}/{p.taskCount} 완료</dd></div>
              <div><dt className="sr-only">수정 이력</dt><dd className="inline-flex items-center gap-1"><History className="size-3" aria-hidden /> rev {p.currentRevision}</dd></div>
            </dl>
            <div className="mt-2"><PriorityBadge value={p.priority} /></div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
