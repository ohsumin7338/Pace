import { PRIORITY_LABEL, TASK_STATUS_LABEL, PLAN_STATUS_LABEL } from "@/lib/validation";

const pr: Record<string, string> = {
  high: "bg-danger-soft text-danger",
  medium: "bg-warning-soft text-warning",
  low: "bg-bg text-muted border border-line",
};
export function PriorityBadge({ value }: { value: string }) {
  return <span className={`chip ${pr[value] ?? ""}`}>우선순위 {PRIORITY_LABEL[value as keyof typeof PRIORITY_LABEL] ?? value}</span>;
}

const st: Record<string, string> = {
  todo: "bg-bg text-muted border border-line",
  in_progress: "bg-primary-soft text-primary",
  done: "bg-success text-white",
};
export function StatusBadge({ value }: { value: string }) {
  return <span className={`chip ${st[value] ?? ""}`}>{TASK_STATUS_LABEL[value as keyof typeof TASK_STATUS_LABEL] ?? value}</span>;
}

export function PlanStatusBadge({ value }: { value: string }) {
  const cls = value === "active" ? "bg-primary-soft text-primary" : "bg-bg text-muted border border-line";
  return <span className={`chip ${cls}`}>{PLAN_STATUS_LABEL[value as keyof typeof PLAN_STATUS_LABEL] ?? value}</span>;
}

export function TagChip({ name }: { name: string }) {
  return <span className="chip border border-line bg-surface text-muted">#{name}</span>;
}

export function DelayBadge() {
  return <span className="chip bg-danger-soft text-danger">지연</span>;
}
export function BlockedBadge({ count }: { count: number }) {
  return <span className="chip bg-warning-soft text-warning">막힘 {count}</span>;
}
