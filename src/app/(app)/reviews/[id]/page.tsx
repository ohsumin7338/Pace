import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Camera, Lightbulb, Radio } from "lucide-react";
import { MetricGrid } from "@/components/metrics";
import { LoadingBlock, PageHeader, ScopeNote, Section } from "@/components/ui/page";
import { formatDate, formatDateTime, formatMinutes } from "@/lib/time";
import { zUuid } from "@/lib/validation";
import { orNotFound } from "@/server/page-utils";
import { getReview } from "@/server/reviews";
import { getStats } from "@/server/stats";
import { requirePageUser } from "@/server/session";

type P = { params: Promise<{ id: string }> };

export default function ReviewPage({ params }: P) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Review params={params} />
    </Suspense>
  );
}

async function Review({ params }: P) {
  const user = await requirePageUser();
  await connection();
  const { id } = await params;
  const r = await orNotFound(() => getReview(user.id, zUuid.parse(id)));
  const s = r.snapshot;
  const live = await getStats(user.id, { planId: r.planId, from: s.scope.from ?? undefined, to: s.scope.to ?? undefined });
  const rows = [
    ["계획 수", s.metrics.plannedCount, live.metrics.plannedCount, "건"],
    ["완료 수", s.metrics.completedCount, live.metrics.completedCount, "건"],
    ["지연 수", s.metrics.delayedCount, live.metrics.delayedCount, "건"],
    ["막힘 수", s.metrics.blockedCount, live.metrics.blockedCount, "건"],
    ["완료율", s.metrics.completionRate, live.metrics.completionRate, "%"],
    ["예상 시간", s.metrics.estimatedMinutes, live.metrics.estimatedMinutes, "분"],
    ["실제 시간", s.metrics.actualMinutes, live.metrics.actualMinutes, "분"],
    ["시간 차이", s.metrics.diffMinutes, live.metrics.diffMinutes, "분"],
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: `/plans/${r.planId}`, label: r.planTitle }}
        title={`${r.planTitle} 회고`}
        description={<span className="num">회고 기간 {formatDate(r.periodStart)} ~ {formatDate(r.periodEnd)} · 작성 {formatDateTime(r.createdAt)}</span>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="잘된 점"><p className="whitespace-pre-wrap text-sm">{r.wentWell}</p></Section>
        <Section title="어려웠던 점"><p className="whitespace-pre-wrap text-sm">{r.difficulties}</p></Section>
        <Section title={<span className="inline-flex items-center gap-1.5"><Lightbulb className="size-4 text-warning" aria-hidden /> 개선점</span>}>
          <p className="whitespace-pre-wrap text-sm" data-testid="review-improvement">{r.improvement}</p>
          <div className="mt-4" data-testid="review-next-plan">
            {r.nextPlanId ? (
              <Link href={`/plans/${r.nextPlanId}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary underline">
                반영된 다음 계획: {r.nextPlanTitle} <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            ) : (
              <Link href={`/plans/new?fromReview=${r.id}`} className="btn-primary btn-sm">다음 계획에 반영</Link>
            )}
          </div>
        </Section>
      </div>

      <Section
        title={<span className="inline-flex items-center gap-1.5"><Camera className="size-4" aria-hidden /> 회고 당시 스냅샷 vs <Radio className="size-4" aria-hidden /> 현재 실시간 집계</span>}
        description={`스냅샷은 ${formatDateTime(r.snapshotAt)} 저장 시점 값이며 이후 바뀌지 않습니다.`}
      >
        <ScopeNote conditions={[s.scope.description]} />
        <div className="mt-3 overflow-x-auto">
          <table className="table-base" data-testid="snapshot-table">
            <thead><tr><th>지표</th><th className="text-right">회고 당시 (스냅샷)</th><th className="text-right">현재 (실시간)</th></tr></thead>
            <tbody>
              {rows.map(([label, a, b, unit]) => (
                <tr key={label} className={a !== b ? "bg-warning-soft/40" : ""}>
                  <th scope="row" className="!text-ink">{label}</th>
                  <td className="num text-right">{a}{unit}{unit === "분" && ` (${formatMinutes(a, label === "시간 차이")})`}</td>
                  <td className="num text-right">{b}{unit}{a !== b && <span className="ml-1 chip bg-warning-soft text-warning">변동</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <section className="space-y-2">
        <h2 className="section-title">현재 실시간 집계 (근거 확인)</h2>
        <MetricGrid m={live.metrics} scope={live.scope} />
      </section>
    </div>
  );
}
