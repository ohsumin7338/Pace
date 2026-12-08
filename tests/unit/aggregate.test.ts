import { describe, expect, it } from "vitest";
import { computeFacts, computeMetrics, dailyTrend, type AggLog, type AggTask } from "@/lib/aggregate";

const T = (id: string, o: Partial<AggTask> = {}): AggTask => ({
  id, planId: "p", planTitle: "P", title: id, status: "in_progress", dueDate: null, estimatedMinutes: 10, priority: "low", ...o,
});
const L = (id: string, taskId: string, o: Partial<AggLog> = {}): AggLog => ({
  id, taskId, startedAt: "2026-12-08T00:00:00Z", endedAt: "2026-12-08T00:30:00Z", breakMinutes: 0, actualMinutes: 30, blockerReason: null, memo: "", ...o,
});

describe("aggregation rules (pure)", () => {
  const today = "2026-12-09";
  it("지연: 오늘 마감 아님, 어제 마감 미완료는 지연, 완료된 과거 마감 아님, 마감일 없음 아님", () => {
    const f = computeFacts([
      T("today", { dueDate: today }),
      T("yesterday", { dueDate: "2026-12-08" }),
      T("donePast", { dueDate: "2026-12-01", status: "done" }),
      T("none"),
    ], [], today);
    expect(f.filter((x) => x.isDelayed).map((x) => x.id)).toEqual(["yesterday"]);
  });
  it("막힘: 같은 할 일의 여러 막힘은 1건, 빈 문자열은 막힘 아님", () => {
    const f = computeFacts([T("a"), T("b"), T("c")], [
      L("1", "a", { blockerReason: "x" }), L("2", "a", { blockerReason: "y" }), L("3", "b", { blockerReason: " " }),
    ], today);
    expect(computeMetrics(f).blockedCount).toBe(1);
  });
  it("실제 시간: 진행 중 타이머(종료 없음)는 제외", () => {
    const f = computeFacts([T("a")], [L("1", "a"), L("2", "a", { endedAt: null, actualMinutes: null })], today);
    expect(computeMetrics(f).actualMinutes).toBe(30);
  });
  it("빈 데이터는 모두 0, 완료율 NaN 없음", () => {
    expect(computeMetrics([])).toEqual({
      plannedCount: 0, completedCount: 0, delayedCount: 0, blockedCount: 0, completionRate: 0, estimatedMinutes: 0, actualMinutes: 0, diffMinutes: 0,
    });
  });
  it("완료율 반올림과 차이 부호", () => {
    const m = computeMetrics(computeFacts([T("a", { status: "done", estimatedMinutes: 60 }), T("b"), T("c")], [L("1", "a", { actualMinutes: 90 })], today));
    expect(m.completionRate).toBe(33.3);
    expect(m.diffMinutes).toBe(90 - 80);
  });
  it("추이는 KST 날짜로 묶고 합계 = 실제 시간", () => {
    const logs = [L("1", "a", { startedAt: "2026-12-08T15:30:00Z" }), L("2", "a", { startedAt: "2026-12-08T14:30:00Z" })];
    expect(dailyTrend(logs, new Set(["a"]))).toEqual([{ date: "2026-12-08", minutes: 30 }, { date: "2026-12-09", minutes: 30 }]);
  });
});
