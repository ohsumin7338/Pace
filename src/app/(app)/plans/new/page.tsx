import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { PlanForm } from "@/components/plans/PlanForm";
import { LoadingBlock, PageHeader } from "@/components/ui/page";
import { addDays, todayKst } from "@/lib/time";
import { zUuid } from "@/lib/validation";
import { getReview } from "@/server/reviews";
import { flatParams, orNotFound, type SP } from "@/server/page-utils";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "계획 추가" };

export default function NewPlanPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="계획 추가" back={{ href: "/plans", label: "계획 목록" }} description="저장하면 이 내용이 최초 계획(revision 1)으로 보존됩니다." />
      <Suspense fallback={<LoadingBlock />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: SP }) {
  const user = await requirePageUser();
  await connection();
  const sp = await flatParams(searchParams);
  const today = todayKst();
  let fromReview: { id: string; improvement: string; planTitle: string } | undefined;
  if (sp.fromReview) {
    const r = await orNotFound(() => getReview(user.id, zUuid.parse(sp.fromReview)));
    if (r.nextPlanId) {
      return (
        <div className="card p-5 text-sm">
          이 회고의 개선점은 이미 <Link className="font-medium text-primary underline" href={`/plans/${r.nextPlanId}`}>{r.nextPlanTitle}</Link> 계획에 반영되었습니다.
        </div>
      );
    }
    fromReview = { id: r.id, improvement: r.improvement, planTitle: r.planTitle };
  }
  return (
    <div className="max-w-3xl">
      <PlanForm
        mode="create"
        fromReview={fromReview}
        initial={{
          title: "",
          description: fromReview ? `이전 회고 개선점: ${fromReview.improvement}` : "",
          startDate: today,
          endDate: addDays(today, 13),
          priority: "medium",
          successCriteria: "",
          estimatedMinutes: 600,
        }}
      />
    </div>
  );
}
