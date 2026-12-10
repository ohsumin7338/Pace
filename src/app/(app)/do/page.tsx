import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { LogForm } from "@/components/logs/LogForm";
import { LogRowActions, RunningTimer, StartTimerButton } from "@/components/logs/LogControls";
import { AutoSubmitSelect } from "@/components/tasks/AutoSubmit";
import { EmptyState, LoadingBlock, PageHeader, Section } from "@/components/ui/page";
import { formatDate, formatDateTime, kstDate } from "@/lib/time";
import { flatParams, type SP } from "@/server/page-utils";
import { listLogs } from "@/server/logs";
import { listPlans } from "@/server/plans";
import { listTasks } from "@/server/tasks";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "실행 기록" };

export default function DoPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="실행 기록 (Do)" description="실제로 한 일을 시작·종료 시각으로 기록합니다. 계획과 할 일의 예상 시간은 바뀌지 않습니다." />
      <Suspense fallback={<LoadingBlock />}>
        <Do searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Do({ searchParams }: { searchParams: SP }) {
  const user = await requirePageUser();
  await connection();
  const sp = await flatParams(searchParams);
  const plans = await listPlans(user.id);
  const planId = sp.planId && plans.some((p) => p.id === sp.planId) ? sp.planId : undefined;
  const [tasks, logs, running] = await Promise.all([
    listTasks(user.id, { planId, sort: "dueDate", order: "asc" }),
    listLogs(user.id, { planId, limit: 300 }),
    listLogs(user.id, { running: true }),
  ]);
  const ended = logs.filter((l) => l.endedAt);
  const runningIds = new Set(running.map((r) => r.taskId));
  const open = tasks.items.filter((t) => t.status !== "done");
  const byDay = new Map<string, typeof ended>();
  for (const l of ended) {
    const d = kstDate(new Date(l.startedAt));
    byDay.set(d, [...(byDay.get(d) ?? []), l]);
  }

  if (plans.length === 0)
    return <EmptyState title="먼저 계획과 할 일을 만들어 주세요" action={<Link href="/plans/new" className="btn-primary btn-sm">계획 추가</Link>} />;

  return (
    <div className="space-y-6">
      {running.length > 0 && (
        <Section title={`진행 중인 타이머 ${running.length}개`} description="시작 시각은 서버에 저장되어 새로고침하거나 다른 브라우저에서 열어도 유지됩니다.">
          <div className="space-y-2">
            {running.map((r) => <RunningTimer key={r.id} log={r} />)}
          </div>
        </Section>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Section title="실행 기록 직접 입력" className="lg:col-span-3">
          {tasks.items.length === 0 ? (
            <EmptyState title="할 일이 없습니다" action={<Link href="/tasks/new" className="btn-primary btn-sm">할 일 추가</Link>} />
          ) : (
            <LogForm nowIso={new Date().toISOString()} tasks={tasks.items.map((t) => ({ id: t.id, title: t.title, planTitle: t.planTitle }))} />
          )}
        </Section>
        <Section title="타이머로 기록" description="미완료 할 일" className="lg:col-span-2">
          {open.length === 0 ? (
            <EmptyState title="미완료 할 일이 없습니다" />
          ) : (
            <ul className="divide-y divide-line">
              {open.slice(0, 12).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <Link href={`/tasks/${t.id}`} className="block truncate hover:underline">{t.title}</Link>
                    <span className="text-xs text-muted">{t.planTitle}</span>
                  </span>
                  {runningIds.has(t.id) ? <span className="chip bg-primary-soft text-primary">진행 중</span> : <StartTimerButton taskId={t.id} />}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section
        title="기록 목록"
        description="한국 날짜별 · 삭제된 기록과 삭제된 할 일의 기록 제외"
        actions={
          <form method="get" action="/do" className="flex items-end gap-2">
            <label htmlFor="do-plan" className="sr-only">계획 필터</label>
            <AutoSubmitSelect id="do-plan" name="planId" defaultValue={planId ?? ""} className="input h-9 w-52">
              <option value="">전체 계획</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </AutoSubmitSelect>
            <noscript><button className="btn-secondary btn-sm">적용</button></noscript>
          </form>
        }
      >
        {ended.length === 0 ? (
          <EmptyState title="종료된 실행 기록이 없습니다" />
        ) : (
          <div className="space-y-5">
            {[...byDay.entries()].map(([day, items]) => (
              <div key={day}>
                <h3 className="mb-1 flex items-center justify-between text-sm font-semibold">
                  <span className="num">{formatDate(day, true)}</span>
                  <span className="num text-xs font-normal text-muted">합계 {items.reduce((s, l) => s + (l.actualMinutes ?? 0), 0)}분</span>
                </h3>
                <ul className="divide-y divide-line rounded-lg border border-line" data-testid="log-list">
                  {items.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <Link href={`/tasks/${l.taskId}`} className="font-medium hover:underline">{l.taskTitle}</Link>
                        <span className="ml-2 text-xs text-muted">{l.planTitle}</span>
                        <p className="num text-xs text-muted">
                          {formatDateTime(l.startedAt)} ~ {formatDateTime(l.endedAt)} · <strong className="text-ink">{l.actualMinutes}분</strong>
                          {l.breakMinutes > 0 && <> (휴식 {l.breakMinutes}분 제외)</>}
                        </p>
                        {l.blockerReason && <p className="text-xs text-warning">막힘: {l.blockerReason}</p>}
                        {l.memo && <p className="text-xs text-muted">{l.memo}</p>}
                      </div>
                      <LogRowActions log={l} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
