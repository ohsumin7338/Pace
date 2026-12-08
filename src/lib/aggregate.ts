// 회고 집계 규칙 (순수 함수 — 단위 테스트 대상). 서버가 DB 에서 읽은 원본 행만 입력으로 받습니다.
import { kstDate } from "./time";

export type AggTask = {
  id: string;
  planId: string;
  planTitle: string;
  title: string;
  status: "todo" | "in_progress" | "done";
  dueDate: string | null;
  estimatedMinutes: number;
  priority: string;
};
export type AggLog = {
  id: string;
  taskId: string;
  startedAt: string; // ISO
  endedAt: string | null;
  breakMinutes: number;
  actualMinutes: number | null; // DB 생성 컬럼
  blockerReason: string | null;
  memo: string;
};

export type TaskFacts = AggTask & {
  isDone: boolean;
  isDelayed: boolean;
  isBlocked: boolean;
  actualMinutes: number;
  diffMinutes: number;
  validLogCount: number;
};

export type Metrics = {
  plannedCount: number;
  completedCount: number;
  delayedCount: number;
  blockedCount: number;
  completionRate: number; // 0~100, 소수 첫째 자리 반올림
  estimatedMinutes: number;
  actualMinutes: number;
  diffMinutes: number; // 실제 - 예상
};

/** 유효한 실행 기록 = 종료 시각이 있는(타이머 종료된) 삭제되지 않은 기록 */
export const isValidLog = (l: AggLog) => l.endedAt !== null && l.actualMinutes !== null;

export function computeFacts(tasks: AggTask[], logs: AggLog[], today: string): TaskFacts[] {
  const byTask = new Map<string, AggLog[]>();
  for (const l of logs) byTask.set(l.taskId, [...(byTask.get(l.taskId) ?? []), l]);
  return tasks.map((t) => {
    const ls = byTask.get(t.id) ?? [];
    const valid = ls.filter(isValidLog);
    const actual = valid.reduce((s, l) => s + (l.actualMinutes ?? 0), 0);
    const isDone = t.status === "done";
    return {
      ...t,
      isDone,
      isDelayed: !isDone && t.dueDate !== null && t.dueDate < today,
      isBlocked: ls.some((l) => l.blockerReason !== null && l.blockerReason.trim() !== ""),
      actualMinutes: actual,
      diffMinutes: actual - t.estimatedMinutes,
      validLogCount: valid.length,
    };
  });
}

export function computeMetrics(facts: TaskFacts[]): Metrics {
  const plannedCount = facts.length;
  const completedCount = facts.filter((f) => f.isDone).length;
  const estimatedMinutes = facts.reduce((s, f) => s + f.estimatedMinutes, 0);
  const actualMinutes = facts.reduce((s, f) => s + f.actualMinutes, 0);
  return {
    plannedCount,
    completedCount,
    delayedCount: facts.filter((f) => f.isDelayed).length,
    blockedCount: facts.filter((f) => f.isBlocked).length,
    completionRate: plannedCount === 0 ? 0 : Math.round((completedCount / plannedCount) * 1000) / 10,
    estimatedMinutes,
    actualMinutes,
    diffMinutes: actualMinutes - estimatedMinutes,
  };
}

export function perPlan(facts: TaskFacts[]) {
  const m = new Map<string, { planId: string; planTitle: string; estimatedMinutes: number; actualMinutes: number; diffMinutes: number; taskCount: number }>();
  for (const f of facts) {
    const cur = m.get(f.planId) ?? { planId: f.planId, planTitle: f.planTitle, estimatedMinutes: 0, actualMinutes: 0, diffMinutes: 0, taskCount: 0 };
    cur.estimatedMinutes += f.estimatedMinutes;
    cur.actualMinutes += f.actualMinutes;
    cur.diffMinutes = cur.actualMinutes - cur.estimatedMinutes;
    cur.taskCount += 1;
    m.set(f.planId, cur);
  }
  return [...m.values()].sort((a, b) => a.planTitle.localeCompare(b.planTitle, "ko") || a.planId.localeCompare(b.planId));
}

/** 기간별 실행 시간 추이: 유효 실행 기록을 시작 시각의 한국 날짜로 묶음 (합계 = 실제 시간) */
export function dailyTrend(logs: AggLog[], taskIds: Set<string>) {
  const m = new Map<string, number>();
  for (const l of logs) {
    if (!taskIds.has(l.taskId) || !isValidLog(l)) continue;
    const d = kstDate(new Date(l.startedAt));
    m.set(d, (m.get(d) ?? 0) + (l.actualMinutes ?? 0));
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, minutes]) => ({ date, minutes }));
}

export function blockerLogs(logs: AggLog[], taskIds: Set<string>) {
  return logs
    .filter((l) => taskIds.has(l.taskId) && l.blockerReason !== null && l.blockerReason.trim() !== "")
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id));
}
