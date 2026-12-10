import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { CalendarRange, Pencil } from "lucide-react";
import { LogForm } from "@/components/logs/LogForm";
import { LogRowActions, RunningTimer, StartTimerButton } from "@/components/logs/LogControls";
import { CompleteToggle, DeleteTaskButton } from "@/components/tasks/TaskActions";
import { BlockedBadge, DelayBadge, PriorityBadge, StatusBadge, TagChip } from "@/components/ui/badges";
import { EmptyState, LoadingBlock, PageHeader, Section } from "@/components/ui/page";
import { formatDate, formatDateTime, formatMinutes } from "@/lib/time";
import { zUuid } from "@/lib/validation";
import { listLogs } from "@/server/logs";
import { orNotFound } from "@/server/page-utils";
import { getTask } from "@/server/tasks";
import { requirePageUser } from "@/server/session";

type P = { params: Promise<{ id: string }> };

export default function TaskDetailPage({ params }: P) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: P) {
  const user = await requirePageUser();
  await connection();
  const { id } = await params;
  const { task, completions } = await orNotFound(() => getTask(user.id, zUuid.parse(id)));
  const logs = await listLogs(user.id, { taskId: task.id });
  const running = logs.filter((l) => !l.endedAt);
  const ended = logs.filter((l) => l.endedAt);
  const diff = task.actualMinutes - task.estimatedMinutes;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/tasks", label: "할 일 목록" }}
        title={<span className={task.status === "done" ? "text-muted" : ""} data-testid="task-detail-title">{task.title}</span>}
        description={
          <Link href={`/plans/${task.planId}`} className="inline-flex items-center gap-1 hover:underline">
            <CalendarRange className="size-3.5" aria-hidden /> {task.planTitle}
          </Link>
        }
        actions={
          <>
            <CompleteToggle taskId={task.id} status={task.status} completionCycle={task.completionCycle} />
            <Link href={`/tasks/${task.id}/edit`} className="btn-secondary btn-sm"><Pencil className="size-3.5" aria-hidden /> 수정</Link>
            <DeleteTaskButton taskId={task.id} version={task.version} title={task.title} redirectTo="/tasks" />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="할 일 정보" className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge value={task.status} />
            <PriorityBadge value={task.priority} />
            {task.isDelayed && <DelayBadge />}
            {task.blockerCount > 0 && <BlockedBadge count={task.blockerCount} />}
            {task.tags.map((t) => <TagChip key={t} name={t} />)}
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm">{task.description || <span className="text-muted">상세 내용 없음</span>}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted">마감일</dt><dd className="num">{formatDate(task.dueDate, true)}</dd></div>
            <div><dt className="text-xs text-muted">예상 시간</dt><dd className="num">{task.estimatedMinutes}분</dd></div>
            <div><dt className="text-xs text-muted">실제 시간</dt><dd className="num">{task.actualMinutes}분</dd></div>
            <div><dt className="text-xs text-muted">차이(실제−예상)</dt><dd className={`num ${diff > 0 ? "text-warning" : ""}`}>{formatMinutes(diff, true)}</dd></div>
          </dl>
          <p className="mt-4 text-xs text-muted">
            생성 {formatDateTime(task.createdAt)} · 수정 {formatDateTime(task.updatedAt)}
            {task.completedAt && <> · 완료 {formatDateTime(task.completedAt)}</>} · 완료 주기 {task.completionCycle} · 버전 {task.version}
          </p>
        </Section>
        <Section title="완료 이력" description="완료 취소해도 기록은 남습니다(취소 시각 표시)">
          {completions.length === 0 ? (
            <p className="text-sm text-muted">아직 완료한 적이 없습니다.</p>
          ) : (
            <ol className="space-y-2 text-sm" data-testid="completion-history">
              {completions.map((c) => (
                <li key={c.id} className="rounded-lg border border-line p-2.5">
                  <span className="font-medium">{c.cycle}번째 완료</span>{" "}
                  {c.revokedAt ? <span className="chip bg-bg text-muted">취소됨</span> : <span className="chip bg-success text-white">활성</span>}
                  <p className="num text-xs text-muted">완료 {formatDateTime(c.completedAt)}{c.revokedAt && <> · 취소 {formatDateTime(c.revokedAt)}</>}</p>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>

      <Section
        title="실행 기록"
        description="예상 시간과 별도로 저장되는 실제 실행 기록. 한 할 일에 여러 건 기록할 수 있습니다."
        actions={running.length === 0 ? <StartTimerButton taskId={task.id} /> : undefined}
      >
        <div className="space-y-3">
          {running.map((l) => <RunningTimer key={l.id} log={{ ...l, taskTitle: "진행 중인 타이머" }} />)}
          {ended.length === 0 ? (
            <EmptyState title="종료된 실행 기록이 없습니다" description="아래에서 시작·종료 시각을 직접 입력하거나 타이머를 사용하세요." />
          ) : (
            <ul className="divide-y divide-line" data-testid="task-logs">
              {ended.map((l) => (
                <li key={l.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm">
                  <div>
                    <p className="num">
                      {formatDateTime(l.startedAt)} ~ {formatDateTime(l.endedAt)}
                      <strong className="ml-2">{l.actualMinutes}분</strong>
                      {l.breakMinutes > 0 && <span className="text-xs text-muted"> (휴식 {l.breakMinutes}분 제외)</span>}
                    </p>
                    {l.blockerReason && <p className="text-xs text-warning">막힘: {l.blockerReason}</p>}
                    {l.memo && <p className="text-xs text-muted">{l.memo}</p>}
                  </div>
                  <LogRowActions log={l} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section title="실행 기록 직접 입력">
        <LogForm fixedTaskId={task.id} nowIso={new Date().toISOString()} />
      </Section>
    </div>
  );
}
