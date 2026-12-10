import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, CalendarRange, Lightbulb, Plus, PlayCircle } from "lucide-react";
import { PublicNotice } from "@/components/PublicNotice";
import { MetricGrid } from "@/components/metrics";
import { CompleteToggle } from "@/components/tasks/TaskActions";
import { BlockedBadge, DelayBadge, PlanStatusBadge } from "@/components/ui/badges";
import { EmptyState, LoadingBlock, ScopeNote, Section } from "@/components/ui/page";
import { formatDate, formatDateTime, formatMinutes, todayKst } from "@/lib/time";
import { listLogs } from "@/server/logs";
import { listPlans } from "@/server/plans";
import { pendingImprovements } from "@/server/reviews";
import { getStats } from "@/server/stats";
import { listTasks } from "@/server/tasks";
import { requirePageUser } from "@/server/session";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-[13px] font-medium text-primary">Plan better. Learn from doing.</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink md:text-[28px]">오늘의 실행이 내일의 계획이 됩니다.</h1>
      </div>
      <PublicNotice />
      <Suspense fallback={<LoadingBlock />}>
        <Dashboard />
      </Suspense>
    </div>
  );
}

async function Dashboard() {
  const user = await requirePageUser();
  await connection();
  const today = todayKst();
  const [plans, stats, dueTasks, logs, improvements] = await Promise.all([
    listPlans(user.id),
    getStats(user.id, {}),
    listTasks(user.id, { dueTo: today, sort: "dueDate", order: "asc" }),
    listLogs(user.id, { limit: 6 }),
    pendingImprovements(user.id, 4),
  ]);
  const active = plans.filter((p) => p.status === "active");
  const todo = dueTasks.items.filter((t) => t.status !== "done");

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">오늘 (한국 시간)</p>
          <p className="num text-lg font-semibold" data-testid="today">{formatDate(today, true)}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/do" className="btn-secondary">
            <PlayCircle className="size-4" aria-hidden /> 실행 기록
          </Link>
          <Link href="/plans/new" className="btn-primary">
            <Plus className="size-4" aria-hidden /> 계획 추가
          </Link>
        </div>
      </div>

      <section aria-labelledby="metrics-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="metrics-title" className="section-title">전체 진행 현황</h2>
          <span className="text-xs text-muted">값을 누르면 해당 값을 구성한 원본 기록이 열립니다</span>
        </div>
        <ScopeNote conditions={stats.scope.conditions} />
        <MetricGrid m={stats.metrics} scope={{}} />
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <Section
          className="lg:col-span-3"
          title="오늘 할 일"
          description="미완료 중 마감일이 오늘이거나 지난 할 일"
          actions={<Link href="/tasks" className="btn-ghost btn-sm">전체 할 일 <ArrowRight className="size-3.5" aria-hidden /></Link>}
        >
          {todo.length === 0 ? (
            <EmptyState title="오늘 마감인 미완료 할 일이 없습니다" description="할 일 화면에서 마감일을 지정하면 여기에 표시됩니다." />
          ) : (
            <ul className="divide-y divide-line">
              {todo.slice(0, 8).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/tasks/${t.id}`} className="block truncate text-sm font-medium hover:underline">{t.title}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <span className="truncate">{t.planTitle}</span>
                      <span>· 마감 {formatDate(t.dueDate)}</span>
                      {t.isDelayed && <DelayBadge />}
                      {t.blockerCount > 0 && <BlockedBadge count={t.blockerCount} />}
                    </div>
                  </div>
                  <CompleteToggle taskId={t.id} status={t.status} completionCycle={t.completionCycle} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          className="lg:col-span-2"
          title="진행 중인 계획"
          actions={<Link href="/plans" className="btn-ghost btn-sm">모든 계획 <ArrowRight className="size-3.5" aria-hidden /></Link>}
        >
          {active.length === 0 ? (
            <EmptyState
              title="진행 중인 계획이 없습니다"
              description="실제로 진행 중인 학습·프로젝트를 계획으로 등록해 보세요."
              action={<Link href="/plans/new" className="btn-primary btn-sm"><Plus className="size-3.5" aria-hidden /> 계획 추가</Link>}
            />
          ) : (
            <ul className="space-y-2.5">
              {active.slice(0, 5).map((p) => {
                const rate = p.taskCount ? Math.round((p.doneCount / p.taskCount) * 100) : 0;
                return (
                  <li key={p.id}>
                    <Link href={`/plans/${p.id}`} className="block rounded-lg border border-line p-3 hover:border-primary/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                          <CalendarRange className="size-4 shrink-0 text-primary" aria-hidden />
                          <span className="truncate">{p.title}</span>
                        </span>
                        <PlanStatusBadge value={p.status} />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-muted">
                        <span className="num">{formatDate(p.startDate)} ~ {formatDate(p.endDate)}</span>
                        <span className="num">할 일 {p.doneCount}/{p.taskCount}</span>
                      </div>
                      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-line" aria-hidden>
                        <span className="block h-full bg-primary" style={{ width: `${rate}%` }} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Section
          className="lg:col-span-3"
          title="최근 실행 기록"
          actions={<Link href="/do" className="btn-ghost btn-sm">실행 기록 <ArrowRight className="size-3.5" aria-hidden /></Link>}
        >
          {logs.length === 0 ? (
            <EmptyState title="아직 실행 기록이 없습니다" description="실행 기록 화면에서 시작·종료 시각을 기록하세요." />
          ) : (
            <ul className="divide-y divide-line">
              {logs.map((l) => (
                <li key={l.id} className="py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/tasks/${l.taskId}`} className="truncate font-medium hover:underline">{l.taskTitle}</Link>
                    <span className="num shrink-0 text-xs font-semibold">
                      {l.endedAt ? formatMinutes(l.actualMinutes) : <span className="text-primary">진행 중</span>}
                    </span>
                  </div>
                  <p className="num mt-0.5 text-xs text-muted">{formatDateTime(l.startedAt)} 시작</p>
                  {l.blockerReason && <p className="mt-0.5 text-xs text-warning">막힘: {l.blockerReason}</p>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          className="lg:col-span-2"
          title="다음 계획에 반영할 개선점"
          description="회고에서 작성했지만 아직 다음 계획과 연결되지 않은 개선점"
        >
          {improvements.length === 0 ? (
            <EmptyState title="반영 대기 중인 개선점이 없습니다" description="회고를 작성하면 개선점이 여기에 모입니다." />
          ) : (
            <ul className="space-y-2.5">
              {improvements.map((r) => (
                <li key={r.id} className="rounded-lg border border-line p-3">
                  <p className="flex items-start gap-1.5 text-sm">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                    <span>{r.improvement}</span>
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
                    <Link href={`/reviews/${r.id}`} className="truncate hover:underline">{r.planTitle} 회고</Link>
                    <Link href={`/plans/new?fromReview=${r.id}`} className="btn-secondary btn-sm shrink-0">다음 계획에 반영</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <p className="text-xs text-muted">시간은 모두 분 단위로 저장되며, 날짜와 시각은 한국 시간(Asia/Seoul) 기준으로 표시합니다.</p>
    </>
  );
}
