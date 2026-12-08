"use client";
// 차트는 서버 집계(getStats) 결과만 그립니다. 같은 데이터를 표로도 함께 제공합니다.
// 색상: dataviz validator 통과 (예상 #4E79D6 / 실제 #0F8A6A, 차이 초과 #C2711E / 절약 #0F8A6A)
import { Bar, BarChart, CartesianGrid, Cell, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMinutes } from "@/lib/time";

export const C = { est: "#4E79D6", act: "#0F8A6A", over: "#C2711E", under: "#0F8A6A", grid: "#E0E5DE", axis: "#6A746D" };

const axisProps = { tick: { fill: C.axis, fontSize: 11 }, axisLine: { stroke: C.grid }, tickLine: false } as const;
const short = (s: string, n = 10) => (s.length > n ? `${s.slice(0, n)}…` : s);

function Tip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-sm">
      <p className="mb-1 font-medium text-ink">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-1.5 text-ink">
          <span className="inline-block size-2 rounded-sm" style={{ background: p.color }} aria-hidden />
          {p.name}: <span className="num font-semibold">{p.value}분</span> <span className="text-muted">({formatMinutes(p.value, p.name.includes("차이"))})</span>
        </p>
      ))}
    </div>
  );
}

export function EstActChart({ rows }: { rows: { name: string; estimatedMinutes: number; actualMinutes: number }[] }) {
  const data = rows.map((r) => ({ name: r.name, 예상: r.estimatedMinutes, 실제: r.actualMinutes }));
  return (
    <div className="h-72" role="img" aria-label="예상 시간 대비 실제 시간 막대 차트. 같은 값은 아래 표에 있습니다.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={C.grid} strokeDasharray="0" />
          <XAxis dataKey="name" {...axisProps} tickFormatter={(v) => short(String(v))} interval={0} />
          <YAxis {...axisProps} width={44} tickFormatter={(v) => `${v}분`} />
          <Tooltip content={<Tip />} cursor={{ fill: "#F7F8F4" }} />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: "#202823" }} />
          <Bar isAnimationActive={false} dataKey="예상" fill={C.est} radius={[4, 4, 0, 0]} maxBarSize={36} />
          <Bar isAnimationActive={false} dataKey="실제" fill={C.act} radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DiffChart({ rows, label }: { rows: { name: string; diffMinutes: number }[]; label: string }) {
  const data = rows.map((r) => ({ name: r.name, "시간 차이": r.diffMinutes }));
  return (
    <div style={{ height: Math.max(160, data.length * 34 + 40) }} role="img" aria-label={`${label} 막대 차트 (양수 = 예상보다 더 걸림). 같은 값은 표에 있습니다.`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke={C.grid} />
          <XAxis type="number" {...axisProps} tickFormatter={(v) => `${v}분`} />
          <YAxis type="category" dataKey="name" {...axisProps} width={110} tickFormatter={(v) => short(String(v), 9)} />
          <ReferenceLine x={0} stroke={C.axis} />
          <Tooltip content={<Tip />} cursor={{ fill: "#F7F8F4" }} />
          <Bar isAnimationActive={false} dataKey="시간 차이" radius={4} maxBarSize={20}>
            {data.map((d) => (
              <Cell key={d.name} fill={d["시간 차이"] > 0 ? C.over : C.under} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendChart({ rows }: { rows: { date: string; minutes: number }[] }) {
  const data = rows.map((r) => ({ name: r.date.slice(5).replace("-", "/"), "실행 시간": r.minutes }));
  return (
    <div className="h-56" role="img" aria-label="날짜별 실행 시간 막대 차트 (한국 날짜 기준). 같은 값은 표에 있습니다.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis dataKey="name" {...axisProps} />
          <YAxis {...axisProps} width={44} tickFormatter={(v) => `${v}분`} />
          <Tooltip content={<Tip />} cursor={{ fill: "#F7F8F4" }} />
          <Bar isAnimationActive={false} dataKey="실행 시간" fill={C.act} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
