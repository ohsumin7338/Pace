import { Suspense } from "react";
import { connection } from "next/server";
import { TaskForm } from "@/components/tasks/TaskForm";
import { LoadingBlock, PageHeader } from "@/components/ui/page";
import { zUuid } from "@/lib/validation";
import { orNotFound } from "@/server/page-utils";
import { listPlans } from "@/server/plans";
import { getTask } from "@/server/tasks";

export const metadata = { title: "할 일 수정" };

export default function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [{ task }, plans] = await Promise.all([orNotFound(() => getTask(zUuid.parse(id))), listPlans()]);
  return (
    <>
      <PageHeader title="할 일 수정" back={{ href: `/tasks/${task.id}`, label: task.title }} />
      <div className="max-w-3xl">
        <TaskForm
          mode="edit"
          taskId={task.id}
          version={task.version}
          plans={plans.map((p) => ({ id: p.id, title: p.title }))}
          initial={{
            planId: task.planId,
            title: task.title,
            description: task.description,
            dueDate: task.dueDate ?? "",
            priority: task.priority,
            estimatedMinutes: task.estimatedMinutes,
            tags: task.tags.join(", "),
            status: task.status,
          }}
        />
      </div>
    </>
  );
}
