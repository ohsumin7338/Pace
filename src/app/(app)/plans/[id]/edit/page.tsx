import { Suspense } from "react";
import { connection } from "next/server";
import { PlanForm } from "@/components/plans/PlanForm";
import { LoadingBlock, PageHeader } from "@/components/ui/page";
import { zUuid } from "@/lib/validation";
import { getPlan } from "@/server/plans";
import { orNotFound } from "@/server/page-utils";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "계획 수정" };

export default function EditPlanPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  await connection();
  const { id } = await params;
  const { plan } = await orNotFound(() => getPlan(user.id, zUuid.parse(id)));
  return (
    <>
      <PageHeader title="계획 수정" back={{ href: `/plans/${plan.id}`, label: plan.title }} description={`현재 revision ${plan.currentRevision}`} />
      <div className="max-w-3xl">
        <PlanForm
          mode="edit"
          planId={plan.id}
          revision={plan.currentRevision}
          initial={{
            title: plan.title,
            description: plan.description,
            startDate: plan.startDate,
            endDate: plan.endDate,
            priority: plan.priority,
            successCriteria: plan.successCriteria,
            estimatedMinutes: plan.estimatedMinutes,
            status: plan.status,
          }}
        />
      </div>
    </>
  );
}
