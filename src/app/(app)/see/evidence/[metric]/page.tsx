import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, XCircle } from "lucide-react";
import { MetricGrid } from "@/components/metrics";
import { BlockedBadge, DelayBadge, PriorityBadge, StatusBadge } from "@/components/ui/badges";
import { EmptyState, LoadingBlock, PageHeader, ScopeNote, Section } from "@/components/ui/page";
import { formatDate, formatDateTime, formatMinutes } from "@/lib/time";
import { flatParams, orNotFound, qs, type SP } from "@/server/page-utils";
import { getEvidence, getStats } from "@/server/stats";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "집계 근거" };

type P = { params: Promise<{ metric: string }>; searchParams: SP };

export default function EvidencePage(props: P) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Evidence {...props} />
    </Suspense>
  );
}

async function Evidence({ params, searchParams }: P) {
  const user = await requirePageUser();
  await connection();
  const { metric } = await params;
  const sp = await flatParams(searchParams);
  const filter = { planId: sp.planId, from: sp.from, to: sp.to };
  const [e, stats] = await Promise.all([orNotFound(() => getEvidence(user.id, metric, filter)), getStats(user.id, filter)]);
  const isTime = e.unit === "minutes";
  const fmtVal = (v: number) => (isTime ? `${v}분 (${formatMinutes(v, e.metric === "diff")})` : `${v}건`);
  const scopeQs = qs(filter);
  const estSum = e.tasks.reduce((s, t) => s + t.estimatedMinutes, 0);
  const actSum = e.tasks.reduce((s, t) => s + t.actualMinutes, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: `/see${scopeQs}`, label: "회고·분석" }}
        title={`${e.label} 근거 기록`}
        description={e.rule}
      />
      <div className="card flex flex-wrap items-center gap-6 p-4">
        <div>
          <p className="text-xs text-muted">표시된 집계 값</p>
          <p className="num text-2xl font-bold" data-testid="evidence-metric-value">{fmtVal(e.metricValue)}</p>
        </div>
        <div>
          <p className="text-xs text-muted">아래 근거 기록의 합</p>
          <p className="num text-2xl font-bold" data-testid="evidence-total">{fmtVal(e.evidenceTotal)}</p>
        </div>
        <p className={`flex items-center gap-1.5 text-sm font-medium ${e.matches ? "text-success" : "text-danger"}`} data-testid="evidence-match">
          {e.matches ? <CheckCircle2 className="size-5" aria-hidden /> : <XCircle className="size-5" aria-hidden />}
          {e.matches ? "일치" : "불일치 — 집계 오류"}
        </p>
      </div>
      <ScopeNote conditions={[...e.scope.conditions, `지표 조건: ${e.rule}`]} />

      {(e.metric !== "actual" || e.tasks.length > 0) && (
        <Section title={`대상 할 일 ${e.tasks.length}건`}>
          {e.tasks.length === 0 ? (
            <EmptyState title="이 지표에 해당하는 할 일이 없습니다" description="값이 0 인 경우 근거 기록도 없습니다." />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base" data-testid="evidence-tasks">
                <thead>
                  <tr>
                    <th>할 일</th><th>계획</th><th>상태</th><th>마감일</th>
                    <th className="text-right">예상</th><th className="text-right">실제</th><th className="text-right">차이</th>
                  </tr>
                </thead>
                <tbody>
                  {e.tasks.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <Link href={`/tasks/${t.id}`} className="font-medium hover:underline">{t.title}</Link>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <PriorityBadge value={t.priority} />
                          {t.isDelayed && <DelayBadge />}
                          {t.isBlocked && <BlockedBadge count={e.logs.filter((l) => l.taskId === t.id).length || 1} />}
                        </div>
                      </td>
                      <td className="text-muted">{t.planTitle}</td>
                      <td><StatusBadge value={t.status} /></td>
                      <td className="num whitespace-nowrap">{formatDate(t.dueDate)}</td>
                      <td className="num text-right">{t.estimatedMinutes}분</td>
                      <td className="num text-right">{t.actualMinutes}분</td>
                      <td className={`num text-right ${t.diffMinutes > 0 ? "text-warning" : ""}`}>{t.diffMinutes > 0 ? "+" : ""}{t.diffMinutes}분</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td colSpan={4}>합계 ({e.tasks.length}건)</td>
                    <td className="num text-right">{estSum}분</td>
                    <td className="num text-right">{actSum}분</td>
                    <td className="num text-right">{actSum - estSum > 0 ? "+" : ""}{actSum - estSum}분</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}

      {(e.metric === "actual" || e.metric === "blocked") && (
        <Section title={e.metric === "actual" ? `유효 실행 기록 ${e.logs.length}건` : `막힘 사유가 기록된 실행 기록 ${e.logs.length}건`}>
          {e.logs.length === 0 ? (
            <EmptyState title="해당 실행 기록이 없습니다" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base" data-testid="evidence-logs">
                <thead><tr><th>할 일</th><th>시작</th><th>종료</th><th className="text-right">휴식</th><th className="text-right">실제</th><th>막힘 사유</th></tr></thead>
                <tbody>
                  {e.logs.map((l) => (
                    <tr key={l.id}>
                      <td><Link href={`/tasks/${l.taskId}`} className="hover:underline">{l.taskTitle}</Link></td>
                      <td className="num whitespace-nowrap">{formatDateTime(l.startedAt)}</td>
                      <td className="num whitespace-nowrap">{l.endedAt ? formatDateTime(l.endedAt) : "진행 중"}</td>
                      <td className="num text-right">{l.breakMinutes}분</td>
                      <td className="num text-right">{l.actualMinutes === null ? "—" : `${l.actualMinutes}분`}</td>
                      <td className="text-warning">{l.blockerReason ?? ""}</td>
                    </tr>
                  ))}
                  {e.metric === "actual" && (
                    <tr className="font-semibold"><td colSpan={4}>합계</td><td className="num text-right">{e.evidenceTotal}분</td><td /></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}

      <section className="space-y-2">
        <h2 className="section-title">같은 범위의 다른 지표</h2>
        <p className="text-xs text-muted">{formatDateTime(stats.computedAt)} 기준 실시간 집계</p>
        <MetricGrid m={stats.metrics} scope={filter} />
      </section>
    </div>
  );
}
