import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Metrics } from "@/lib/aggregate";
import { formatMinutes } from "@/lib/time";
import type { Metric } from "@/lib/validation";

type Scope = { planId?: string | null; from?: string | null; to?: string | null };

export function evidenceHref(metric: Metric, scope: Scope) {
  const u = new URLSearchParams();
  if (scope.planId) u.set("planId", scope.planId);
  if (scope.from) u.set("from", scope.from);
  if (scope.to) u.set("to", scope.to);
  const s = u.toString();
  return `/see/evidence/${metric}${s ? `?${s}` : ""}`;
}

function Card({ metric, label, value, sub, tone, scope }: { metric: Metric; label: string; value: string; sub?: string; tone?: "danger" | "warning" | "success"; scope: Scope }) {
  const toneCls = tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : tone === "success" ? "text-success" : "text-ink";
  return (
    <Link
      href={evidenceHref(metric, scope)}
      className="group card flex flex-col justify-between p-4 transition-colors hover:border-primary/40 hover:bg-primary-soft/30"
      aria-label={`${label} ${value} — 근거 기록 보기`}
      data-metric={metric}
    >
      <span className="flex items-center justify-between text-xs font-medium text-muted">
        {label}
        <ArrowUpRight className="size-3.5 opacity-40 transition-opacity group-hover:opacity-100" aria-hidden />
      </span>
      <span className={`num mt-2 text-2xl font-bold tracking-tight ${toneCls}`} data-testid={`metric-${metric}`}>
        {value}
      </span>
      {sub && <span className="mt-1 text-[11px] text-muted">{sub}</span>}
    </Link>
  );
}

export function MetricGrid({ m, scope }: { m: Metrics; scope: Scope }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Card metric="planned" label="계획 수(할 일)" value={`${m.plannedCount}`} sub="삭제 제외 전체 할 일" scope={scope} />
        <Card metric="completed" label="완료 수" value={`${m.completedCount}`} sub={`완료율 ${m.completionRate}%`} tone="success" scope={scope} />
        <Card metric="delayed" label="지연 수" value={`${m.delayedCount}`} sub="미완료 · 마감일 지남" tone={m.delayedCount ? "danger" : undefined} scope={scope} />
        <Card metric="blocked" label="막힘 수" value={`${m.blockedCount}`} sub="막힘 기록된 할 일" tone={m.blockedCount ? "warning" : undefined} scope={scope} />
        <Link
          href={evidenceHref("completed", scope)}
          className="card col-span-2 flex flex-col justify-between p-4 hover:border-primary/40 sm:col-span-1"
          aria-label={`완료율 ${m.completionRate}% — 완료 근거 보기`}
        >
          <span className="text-xs font-medium text-muted">완료율</span>
          <span className="num mt-2 text-2xl font-bold" data-testid="metric-rate">{m.completionRate}%</span>
          <span className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
            <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, m.completionRate)}%` }} />
          </span>
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card metric="estimated" label="예상 시간" value={formatMinutes(m.estimatedMinutes)} sub={`${m.estimatedMinutes}분 · 할 일 예상 합계`} scope={scope} />
        <Card metric="actual" label="실제 시간" value={formatMinutes(m.actualMinutes)} sub={`${m.actualMinutes}분 · 종료된 실행 기록 합계`} scope={scope} />
        <Card
          metric="diff"
          label="시간 차이 (실제 − 예상)"
          value={formatMinutes(m.diffMinutes, true)}
          sub={m.diffMinutes > 0 ? "예상보다 더 걸림" : m.diffMinutes < 0 ? "예상보다 덜 걸림" : "예상과 같음"}
          tone={m.diffMinutes > 0 ? "warning" : undefined}
          scope={scope}
        />
      </div>
    </div>
  );
}
