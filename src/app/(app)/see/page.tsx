import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ZodError } from "zod";
import { Lightbulb, NotebookPen } from "lucide-react";
import { MetricGrid } from "@/components/metrics";
import { DiffChart, EstActChart, TrendChart } from "@/components/see/Charts";
import { AutoSubmitSelect } from "@/components/tasks/AutoSubmit";
import { EmptyState, LoadingBlock, PageHeader, ScopeNote, Section } from "@/components/ui/page";
import { formatDate, formatDateTime, formatMinutes } from "@/lib/time";
import { flatParams, qs, type SP } from "@/server/page-utils";
import { listPlans } from "@/server/plans";
import { listReviews } from "@/server/reviews";
import { getStats } from "@/server/stats";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "회고·분석" };

export default function SeePage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="회고·분석" description="계획과 실제 실행의 차이를 서버 데이터로 집계합니다. 모든 값은 눌러서 근거 기록을 확인할 수 있습니다." />
      <Suspense fallback={<LoadingBlock />}>
        <See searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function See({ searchParams }: { searchParams: SP }) {
  const user = await requirePageUser();
  await connection();
  const sp = await flatParams(searchParams);
  const plans = await listPlans(user.id);
  const planId = sp.planId && plans.some((p) => p.id === sp.planId) ? sp.planId : undefined;
  let invalid = false;
  let stats;
  try {
    stats = await getStats(user.id, { planId, from: sp.from, to: sp.to });
  } catch (e) {
    if (!(e instanceof ZodError)) throw e;
    invalid = true;
    stats = await getStats(user.id, { planId });
  }
  const reviews = await listReviews(user.id, { planId, limit: 6 });
  const scope = { planId: stats.scope.planId, from: stats.scope.from, to: stats.scope.to };
  const taskRows = stats.perTask.map((t) => ({ name: t.title, ...t }));
  const planRows = stats.perPlan.map((p) => ({ name: p.planTitle, ...p }));

  return (
    <div className="space-y-6">
      <form method="get" action="/see" className="card flex flex-wrap items-end gap-3 p-4" aria-label="집계 범위 선택">
        <div className="min-w-48 flex-1">
          <label htmlFor="planId" className="text-[11px] text-muted">집계 단위(계획)</label>
          <AutoSubmitSelect id="planId" name="planId" defaultValue={planId ?? ""} className="input h-9">
            <option value="">전체 계획</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </AutoSubmitSelect>
        </div>
        <div>
          <label htmlFor="from" className="text-[11px] text-muted">마감일 기간 From</label>
          <input id="from" type="date" name="from" defaultValue={stats.scope.from ?? ""} className="input h-9 num" />
        </div>
        <div>
          <label htmlFor="to" className="text-[11px] text-muted">마감일 기간 To</label>
          <input id="to" type="date" name="to" defaultValue={stats.scope.to ?? ""} className="input h-9 num" />
        </div>
        <button type="submit" className="btn-primary">적용</button>
        {(sp.from || sp.to || planId) && <Link href="/see" className="btn-ghost">초기화</Link>}
        {planId && (
          <Link href={`/reviews/new${qs({ planId, from: stats.scope.from, to: stats.scope.to })}`} className="btn-secondary ml-auto">
            <NotebookPen className="size-4" aria-hidden /> 이 범위로 회고 작성
          </Link>
        )}
      </form>
      {invalid && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">기간 값이 올바르지 않아 기간 조건 없이 집계했습니다.</p>}

      <section className="space-y-3" aria-label="실시간 집계">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-title">실시간 집계 <span className="text-xs font-normal text-muted">· {formatDateTime(stats.computedAt)} 기준</span></h2>
        </div>
        <ScopeNote conditions={stats.scope.conditions} />
        <MetricGrid m={stats.metrics} scope={scope} />
      </section>

      {stats.metrics.plannedCount === 0 ? (
        <EmptyState title="집계할 할 일이 없습니다" description="차트를 채우기 위한 임의 데이터는 만들지 않습니다. 계획에 할 일과 실행 기록을 추가하면 여기에 표시됩니다." />
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Section title={planId ? "할 일별 예상 vs 실제 시간" : "계획별 예상 vs 실제 시간"} description="단위: 분 · 실제 = 종료된 실행 기록 합계">
              <EstActChart rows={planId ? taskRows : planRows} />
              <DataTable rows={planId ? taskRows : planRows} first={planId ? "할 일" : "계획"} />
            </Section>
            <Section title="기간별 실행 시간 추이" description="유효 실행 기록을 시작 시각의 한국 날짜로 묶은 합계 (총합 = 실제 시간)">
              {stats.trend.length === 0 ? (
                <EmptyState title="종료된 실행 기록이 없습니다" />
              ) : (
                <>
                  <TrendChart rows={stats.trend} />
                  <table className="table-base mt-3">
                    <caption className="sr-only">날짜별 실행 시간</caption>
                    <thead><tr><th>날짜</th><th className="text-right">실행 시간</th></tr></thead>
                    <tbody>
                      {stats.trend.map((t) => (
                        <tr key={t.date}><td className="num">{formatDate(t.date, true)}</td><td className="num text-right">{t.minutes}분</td></tr>
                      ))}
                      <tr className="font-semibold"><td>합계</td><td className="num text-right">{stats.trend.reduce((s, t) => s + t.minutes, 0)}분</td></tr>
                    </tbody>
                  </table>
                </>
              )}
            </Section>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="계획별 시간 차이" description="실제 − 예상 (분). 주황 = 예상보다 더 걸림, 초록 = 덜 걸림">
              <DiffChart rows={planRows} label="계획별 시간 차이" />
            </Section>
            <Section title="할 일별 시간 차이" description="실제 − 예상 (분)">
              <DiffChart rows={taskRows} label="할 일별 시간 차이" />
            </Section>
          </div>
          <Section title="막힘 사유 기록" description="집계 대상 할 일의 막힘 사유가 기록된 실행 기록 (최신 순)">
            {stats.blockers.length === 0 ? (
              <EmptyState title="기록된 막힘 사유가 없습니다" />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>할 일</th><th>막힘 사유</th><th>실행 시작</th><th className="text-right">실제 시간</th></tr></thead>
                  <tbody>
                    {stats.blockers.map((b) => (
                      <tr key={b.id}>
                        <td><Link href={`/tasks/${b.taskId}`} className="hover:underline">{b.taskTitle}</Link></td>
                        <td className="text-warning">{b.blockerReason}</td>
                        <td className="num whitespace-nowrap text-muted">{formatDateTime(b.startedAt)}</td>
                        <td className="num text-right">{b.actualMinutes === null ? "진행 중" : `${b.actualMinutes}분`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </>
      )}

      <Section title="최근 회고" description="회고에 저장된 숫자는 작성 당시 스냅샷이며 위 실시간 집계와 다를 수 있습니다.">
        {reviews.length === 0 ? (
          <EmptyState title="아직 회고가 없습니다" description={planId ? undefined : "계획을 선택하면 해당 범위로 회고를 작성할 수 있습니다."} />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {reviews.map((r) => (
              <li key={r.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex justify-between gap-2">
                  <Link href={`/reviews/${r.id}`} className="font-medium hover:underline">{r.planTitle}</Link>
                  <span className="num text-xs text-muted">{formatDate(r.periodStart)}~{formatDate(r.periodEnd)}</span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  스냅샷({formatDateTime(r.snapshotAt)}): 완료 {r.snapshot.metrics.completedCount}/{r.snapshot.metrics.plannedCount} · 차이 {formatMinutes(r.snapshot.metrics.diffMinutes, true)}
                </p>
                <p className="mt-2 flex gap-1.5"><Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />{r.improvement}</p>
                <p className="mt-2 text-xs">
                  {r.nextPlanId ? (
                    <Link href={`/plans/${r.nextPlanId}`} className="text-primary underline">반영된 다음 계획: {r.nextPlanTitle}</Link>
                  ) : (
                    <Link href={`/plans/new?fromReview=${r.id}`} className="btn-secondary btn-sm">다음 계획에 반영</Link>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function DataTable({ rows, first }: { rows: { name: string; estimatedMinutes: number; actualMinutes: number; diffMinutes: number }[]; first: string }) {
  const sum = rows.reduce((s, r) => ({ e: s.e + r.estimatedMinutes, a: s.a + r.actualMinutes }), { e: 0, a: 0 });
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="table-base">
        <caption className="sr-only">예상·실제·차이 표</caption>
        <thead><tr><th>{first}</th><th className="text-right">예상</th><th className="text-right">실제</th><th className="text-right">차이</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.name}-${i}`}>
              <td className="max-w-48 truncate">{r.name}</td>
              <td className="num text-right">{r.estimatedMinutes}분</td>
              <td className="num text-right">{r.actualMinutes}분</td>
              <td className={`num text-right ${r.diffMinutes > 0 ? "text-warning" : ""}`}>{r.diffMinutes > 0 ? "+" : ""}{r.diffMinutes}분</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td>합계</td>
            <td className="num text-right">{sum.e}분</td>
            <td className="num text-right">{sum.a}분</td>
            <td className="num text-right">{sum.a - sum.e > 0 ? "+" : ""}{sum.a - sum.e}분</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
