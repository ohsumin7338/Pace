import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { TaskForm } from "@/components/tasks/TaskForm";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/page";
import { flatParams, type SP } from "@/server/page-utils";
import { listPlans } from "@/server/plans";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "할 일 추가" };

export default function NewTaskPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="할 일 추가" back={{ href: "/tasks", label: "할 일 목록" }} />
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
  const plans = await listPlans(user.id);
  if (plans.length === 0)
    return <EmptyState title="먼저 계획을 만들어 주세요" description="모든 할 일은 기존 계획에 연결되어야 합니다." action={<Link href="/plans/new" className="btn-primary btn-sm">계획 추가</Link>} />;
  const planId = plans.some((p) => p.id === sp.planId) ? sp.planId : plans.find((p) => p.status === "active")?.id ?? plans[0].id;
  return (
    <div className="max-w-3xl">
      <TaskForm
        mode="create"
        plans={plans.map((p) => ({ id: p.id, title: p.title }))}
        initial={{ planId, title: "", description: "", dueDate: "", priority: "medium", estimatedMinutes: 30, tags: "", status: "todo" }}
      />
    </div>
  );
}
