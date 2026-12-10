import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, History, Lightbulb, LineChart, NotebookPen, Pencil, Plus } from "lucide-react";
import { MetricGrid } from "@/components/metrics";
import { CompleteToggle } from "@/components/tasks/TaskActions";
import { BlockedBadge, DelayBadge, PlanStatusBadge, PriorityBadge, StatusBadge } from "@/components/ui/badges";
import { EmptyState, LoadingBlock, PageHeader, ScopeNote, Section } from "@/components/ui/page";
import { formatDate, formatDateTime, formatMinutes } from "@/lib/time";
import { PLAN_STATUS_LABEL, PRIORITY_LABEL, zUuid } from "@/lib/validation";
import { listLogs } from "@/server/logs";
import { orNotFound } from "@/server/page-utils";
import { getPlan, PLAN_FIELD_LABEL, PLAN_FIELDS, type PlanField, type RevisionDto } from "@/server/plans";
import { listReviews } from "@/server/reviews";
import { getStats } from "@/server/stats";
import { listTasks } from "@/server/tasks";
import { requirePageUser } from "@/server/session";

type P = { params: Promise<{ id: string }> };

export default function PlanDetailPage({ params }: P) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Detail params={params} />
    </Suspense>
  );
}

function fmt(field: PlanField, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (field === "priority") return PRIORITY_LABEL[v as keyof typeof PRIORITY_LABEL] ?? String(v);
  if (field === "status") return PLAN_STATUS_LABEL[v as keyof typeof PLAN_STATUS_LABEL] ?? String(v);
  if (field === "estimatedMinutes") return `${v}분 (${formatMinutes(Number(v))})`;
  if (field === "startDate" || field === "endDate") return formatDate(String(v));
  return String(v);
}

async function Detail({ params }: P) {
  const user = await requirePageUser();
  await connection();
  const { id } = await params;
  const { plan, revisions, sourceReview } = await orNotFound(() => getPlan(user.id, zUuid.parse(id)));
  const [stats, tasks, logs, reviews] = await Promise.all([
    getStats(user.id, { planId: plan.id }),
    listTasks(user.id, { planId: plan.id, sort: "dueDate", order: "asc" }),
    listLogs(user.id, { planId: plan.id, limit: 20 }),
    listReviews(user.id, { planId: plan.id }),
  ]);
  const original = revisions[0];

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/plans", label: "계획 목록" }}
        title={<span className="flex flex-wrap items-center gap-2">{plan.title} <PlanStatusBadge value={plan.status} /></span>}
        description={
          <span className="num">
            {formatDate(plan.startDate)} ~ {formatDate(plan.endDate)} · 현재 revision {plan.currentRevision} · 최종 수정 {formatDateTime(plan.updatedAt)}
          </span>
        }
        actions={
          <>
            <Link href={`/plans/${plan.id}/edit`} className="btn-secondary"><Pencil className="size-4" aria-hidden /> 수정</Link>
            <Link href={`/reviews/new?planId=${plan.id}`} className="btn-secondary"><NotebookPen className="size-4" aria-hidden /> 회고 작성</Link>
            <Link href={`/tasks/new?planId=${plan.id}`} className="btn-primary"><Plus className="size-4" aria-hidden /> 할 일 추가</Link>
          </>
        }
      />

      {(plan.carriedImprovement || sourceReview) && (
        <div className="rounded-xl border border-accent bg-accent/25 p-4" data-testid="plan-source-review">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary-dark">
            <Lightbulb className="size-4" aria-hidden /> 이전 회고에서 반영한 개선점
          </p>
          <p className="mt-1 text-sm">{plan.carriedImprovement}</p>
          {sourceReview && (
            <Link href={`/reviews/${sourceReview.id}`} className="mt-1 inline-block text-xs text-primary underline">
              원본 회고: {sourceReview.planTitle} ({formatDateTime(sourceReview.createdAt)})
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="현재 계획" className="lg:col-span-1">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-xs text-muted">설명</dt><dd className="mt-0.5 whitespace-pre-wrap">{plan.description || "—"}</dd></div>
            <div><dt className="text-xs text-muted">성공 기준</dt><dd className="mt-0.5 whitespace-pre-wrap">{plan.successCriteria}</dd></div>
            <div className="flex gap-6">
              <div><dt className="text-xs text-muted">우선순위</dt><dd className="mt-1"><PriorityBadge value={plan.priority} /></dd></div>
              <div><dt className="text-xs text-muted">계획 예상 시간</dt><dd className="num mt-0.5">{plan.estimatedMinutes}분 ({formatMinutes(plan.estimatedMinutes)})</dd></div>
            </div>
            <div><dt className="text-xs text-muted">고유 ID</dt><dd className="num mt-0.5 break-all text-xs text-muted">{plan.id}</dd></div>
            <div className="text-xs text-muted">생성 {formatDateTime(plan.createdAt)} · 수정 {formatDateTime(plan.updatedAt)}</div>
          </dl>
        </Section>

        <Section
          title="최초 계획 vs 현재 계획"
          description="revision 1(최초)은 수정·삭제할 수 없도록 DB 에서 보호됩니다."
          className="lg:col-span-2"
        >
          <div className="overflow-x-auto">
            <table className="table-base" data-testid="original-vs-current">
              <thead>
                <tr><th>항목</th><th>최초 (rev 1)</th><th>현재 (rev {plan.currentRevision})</th></tr>
              </thead>
              <tbody>
                {PLAN_FIELDS.map((f) => {
                  const a = original?.[f];
                  const b = plan[f];
                  const changed = a !== b;
                  return (
                    <tr key={f} className={changed ? "bg-warning-soft/50" : ""}>
                      <th scope="row" className="!border-line/70 !text-ink">{PLAN_FIELD_LABEL[f]}{changed && <span className="ml-1 chip bg-warning-soft text-warning">변경</span>}</th>
                      <td className="whitespace-pre-wrap text-muted">{fmt(f, a)}</td>
                      <td className="whitespace-pre-wrap">{fmt(f, b)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      </div>

      <Section title={<span className="inline-flex items-center gap-1.5"><History className="size-4" aria-hidden /> 수정 이력</span>} description={`총 ${revisions.length}개 버전 · 같은 plan_id 유지`}>
        <ol className="relative space-y-4 border-l border-line pl-5" data-testid="revision-history">
          {[...revisions].reverse().map((r) => (
            <RevisionItem key={r.id} r={r} prev={revisions.find((x) => x.revision === r.revision - 1)} />
          ))}
        </ol>
      </Section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title">이 계획의 실시간 집계</h2>
          <Link href={`/see?planId=${plan.id}`} className="btn-ghost btn-sm"><LineChart className="size-3.5" aria-hidden /> 회고·분석에서 보기</Link>
        </div>
        <ScopeNote conditions={stats.scope.conditions} />
        <MetricGrid m={stats.metrics} scope={{ planId: plan.id }} />
      </section>

      <Section
        title="할 일"
        description="이 계획에 연결된 삭제되지 않은 할 일"
        actions={<Link href={`/tasks?planId=${plan.id}`} className="btn-ghost btn-sm">검색·필터 <ArrowRight className="size-3.5" aria-hidden /></Link>}
      >
        {tasks.items.length === 0 ? (
          <EmptyState title="할 일이 없습니다" action={<Link href={`/tasks/new?planId=${plan.id}`} className="btn-primary btn-sm"><Plus className="size-3.5" aria-hidden /> 할 일 추가</Link>} />
        ) : (
          <ul className="divide-y divide-line">
            {tasks.items.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link href={`/tasks/${t.id}`} className="font-medium hover:underline">{t.title}</Link>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <StatusBadge value={t.status} />
                    <span className="num">마감 {formatDate(t.dueDate)}</span>
                    <span>· 예상 {formatMinutes(t.estimatedMinutes)} · 실제 {formatMinutes(t.actualMinutes)}</span>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="관련 실행 기록" description="최근 20건" actions={<Link href={`/do?planId=${plan.id}`} className="btn-ghost btn-sm">실행 기록 <ArrowRight className="size-3.5" aria-hidden /></Link>}>
          {logs.length === 0 ? (
            <EmptyState title="실행 기록이 없습니다" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {logs.map((l) => (
                <li key={l.id} className="py-2">
                  <div className="flex justify-between gap-2">
                    <Link href={`/tasks/${l.taskId}`} className="truncate hover:underline">{l.taskTitle}</Link>
                    <span className="num shrink-0 text-xs font-semibold">{l.endedAt ? `${l.actualMinutes}분` : "진행 중"}</span>
                  </div>
                  <p className="num text-xs text-muted">{formatDateTime(l.startedAt)} ~ {l.endedAt ? formatDateTime(l.endedAt) : "…"}</p>
                  {l.blockerReason && <p className="text-xs text-warning">막힘: {l.blockerReason}</p>}
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="회고" actions={<Link href={`/reviews/new?planId=${plan.id}`} className="btn-ghost btn-sm">회고 작성</Link>}>
          {reviews.length === 0 ? (
            <EmptyState title="아직 회고가 없습니다" />
          ) : (
            <ul className="space-y-2">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-lg border border-line p-3 text-sm">
                  <Link href={`/reviews/${r.id}`} className="font-medium hover:underline">{formatDate(r.periodStart)} ~ {formatDate(r.periodEnd)} 회고</Link>
                  <p className="mt-1 text-xs text-muted">개선점: {r.improvement}</p>
                  <p className="mt-1 text-xs">
                    {r.nextPlanId ? (
                      <Link className="text-primary underline" href={`/plans/${r.nextPlanId}`}>다음 계획: {r.nextPlanTitle}</Link>
                    ) : (
                      <Link className="text-warning underline" href={`/plans/new?fromReview=${r.id}`}>다음 계획에 반영하기</Link>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function RevisionItem({ r, prev }: { r: RevisionDto; prev?: RevisionDto }) {
  return (
    <li className="relative">
      <span className={`absolute -left-[27px] top-1 size-3 rounded-full border-2 border-surface ${r.revision === 1 ? "bg-primary" : "bg-muted"}`} aria-hidden />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">revision {r.revision}</span>
        {r.revision === 1 && <span className="chip bg-primary-soft text-primary">최초 계획</span>}
        <span className="num text-xs text-muted">{formatDateTime(r.createdAt)}</span>
      </div>
      {r.changeNote && <p className="mt-0.5 text-xs text-muted">사유: {r.changeNote}</p>}
      {r.revision > 1 && prev ? (
        <ul className="mt-1.5 space-y-1 text-[13px]">
          {(r.changedFields as PlanField[]).map((f) => (
            <li key={f} className="flex flex-wrap gap-1">
              <span className="font-medium">{PLAN_FIELD_LABEL[f] ?? f}:</span>
              <span className="text-muted line-through decoration-muted/50">{fmt(f, prev[f])}</span>
              <span aria-hidden>→</span>
              <span className="sr-only">에서</span>
              <span>{fmt(f, r[f])}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[13px] text-muted">
          {r.title} · {formatDate(r.startDate)}~{formatDate(r.endDate)} · 예상 {r.estimatedMinutes}분 · 우선순위 {PRIORITY_LABEL[r.priority]}
        </p>
      )}
    </li>
  );
}
