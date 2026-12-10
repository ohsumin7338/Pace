// 5일 관찰 LAB 규칙 검증 (로컬 pace_t07_test DB 전용).
// 날짜 진행은 서버 함수의 테스트 전용 now 인자로만 흉내 낸다. API 라우트는 now 를 받지 않으므로 운영에서는 항상 서버 시각을 쓴다.
// 여기서 만드는 기록은 테스트 데이터이며 실제 5일 관찰 기록이 아니다.
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as plansRoute from "@/app/api/plans/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as logsRoute from "@/app/api/logs/route";
import * as labDaysRoute from "@/app/api/lab/days/route";
import * as labRecordRoute from "@/app/api/lab/days/[id]/record/route";
import { changeRule, getLab, planDay, recordDay, startRun } from "@/server/observation";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

let me: TestUser;
let other: TestUser;
let t60: string, t90: string, t30: string;
// 한국 날짜 d 의 정오(UTC 03:00)
const at = (d: string) => new Date(`${d}T03:00:00Z`);
const D = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];

async function log(taskId: string, day: string, startHHMM: string, minutes: number) {
  const s = new Date(`${day}T${startHHMM}:00+09:00`);
  const r = await call(logsRoute.POST, { body: { taskId, startedAt: s.toISOString(), endedAt: new Date(s.getTime() + minutes * 60000).toISOString() } });
  if (r.status !== 201) throw new Error(JSON.stringify(r.json));
}

beforeEach(async () => {
  await truncateAll();
  me = await signUp("obs");
  other = await signUp("other");
  setActor(me);
  const plan = (await call(plansRoute.POST, { body: basePlan })).json.id;
  const mk = async (title: string, m: number) =>
    (await call(tasksRoute.POST, { body: { planId: plan, title, priority: "medium", estimatedMinutes: m } })).json.id as string;
  t60 = await mk("예상 60", 60);
  t90 = await mk("예상 90", 90);
  t30 = await mk("예상 30", 30);
});

describe("5일 관찰 LAB", () => {
  it("설계는 시작 시 고정되고 진행 중 실험은 1개", async () => {
    const r = await startRun(me.id, { now: at(D[0]) });
    expect(r).toMatchObject({ unit: "분", timezone: "Asia/Seoul", weekStartDay: "monday", startDate: D[0], status: "active" });
    await expect(startRun(me.id, { now: at(D[0]) })).rejects.toMatchObject({ code: "RUN_ALREADY_ACTIVE" });
    await expect(getPool().query("update observation_runs set question = '바꿈 질문입니다' where id = $1", [r.id])).rejects.toThrow(/frozen/);
  });

  it("전체 흐름: 2일 기록 → 규칙 변경 1회 → 3~5일 80% 제한 → 요약(소수 첫째 자리, 후−전)", async () => {
    await startRun(me.id, { now: at(D[0]) });
    // 1일차: 예상 150, 실제 60+120=180 → 오차 30
    const d1 = await planDay(me.id, { availableMinutes: 240, taskIds: [t60, t90] }, { now: at(D[0]) });
    expect(d1).toMatchObject({ dayNumber: 1, ruleVersion: 1, plannedMinutes: 150, observedDate: D[0] });
    await log(t60, D[0], "09:00", 60);
    await log(t90, D[0], "13:00", 120);
    // 다른 날짜·계획 밖 할 일의 기록은 합계에 들어가지 않음
    await log(t30, D[0], "15:00", 30);
    await log(t60, D[1], "09:00", 45);
    // 규칙 변경은 아직 불가
    await expect(changeRule(me.id, { reason: "아직 이틀 전입니다" })).rejects.toMatchObject({ code: "NEED_TWO_DAYS" });
    const r1 = await recordDay(me.id, d1.id, {}, { now: at(D[0]) });
    expect(r1).toMatchObject({ status: "recorded", actualMinutes: 180, metricValue: 30 });
    expect(r1.sourceExecutionLogIds).toHaveLength(2);
    // 같은 날 두 번째 계획 불가, 확정값 변경 불가
    await expect(planDay(me.id, { availableMinutes: 100, taskIds: [t30] }, { now: at(D[0]) })).rejects.toMatchObject({ code: "DAY_ALREADY_USED" });
    await expect(recordDay(me.id, d1.id, {}, { now: at(D[0]) })).rejects.toMatchObject({ code: "ALREADY_RECORDED" });
    await expect(getPool().query("update daily_observations set actual_minutes = 1, metric_value = 149 where id = $1", [d1.id])).rejects.toThrow(/final/);

    // 2일차: 예상 60, 실제 45 → 15
    const d2 = await planDay(me.id, { availableMinutes: 200, taskIds: [t60] }, { now: at(D[1]) });
    // 3일차를 규칙 변경 전에 계획할 수 없음 (2일차 미확정 상태에서도)
    const r2 = await recordDay(me.id, d2.id, {}, { now: at(D[1]) });
    expect(r2.metricValue).toBe(15);
    await expect(planDay(me.id, { availableMinutes: 100, taskIds: [t30] }, { now: at(D[2]) })).rejects.toMatchObject({ code: "RULE_CHANGE_REQUIRED" });

    const c = await changeRule(me.id, { reason: "이틀 동안 계획이 실제보다 빠듯했다" });
    expect(c).toMatchObject({ day1RecordId: d1.id, day2RecordId: d2.id });
    await expect(changeRule(me.id, { reason: "두 번째 변경 시도" })).rejects.toMatchObject({ code: "RULE_ALREADY_CHANGED" });

    // 3일차: 가용 100 → 허용 80. 90 은 거절, 60 은 허용
    await expect(planDay(me.id, { availableMinutes: 100, taskIds: [t90] }, { now: at(D[2]) })).rejects.toMatchObject({ code: "OVER_PLAN_LIMIT" });
    expect(await count("daily_observations", "day_number = 3")).toBe(0);
    const d3 = await planDay(me.id, { availableMinutes: 100, taskIds: [t60] }, { now: at(D[2]) });
    expect(d3).toMatchObject({ dayNumber: 3, ruleVersion: 2, plannedMinutes: 60 });
    await log(t60, D[2], "10:00", 70);
    expect((await recordDay(me.id, d3.id, {}, { now: at(D[2]) })).metricValue).toBe(10);
    // 4일차: 기록 없음 → 확인 없이는 거절, 확인하면 실제 0
    const d4 = await planDay(me.id, { availableMinutes: 100, taskIds: [t30] }, { now: at(D[3]) });
    await expect(recordDay(me.id, d4.id, {}, { now: at(D[3]) })).rejects.toMatchObject({ code: "NO_LOGS_CONFIRM" });
    expect(await recordDay(me.id, d4.id, { confirmedNoWork: true }, { now: at(D[3]) })).toMatchObject({ actualMinutes: 0, metricValue: 30, confirmedNoWork: true });
    // 5일차: 예상 30, 실제 30 → 0
    const d5 = await planDay(me.id, { availableMinutes: 100, taskIds: [t30] }, { now: at(D[4]) });
    await log(t30, D[4], "08:00", 30);
    await recordDay(me.id, d5.id, {}, { now: at(D[4]) });

    const lab = await getLab(me.id, { now: at(D[4]) });
    expect(lab.run!.status).toBe("completed");
    expect(lab.next).toBe("done");
    // 전: 30, 15 → 평균 22.5 / 후: 10, 30, 0 → 평균 13.3 / 전체 85/5 = 17.0 / 차이 13.3 − 22.5 = −9.2
    expect(lab.summary).toEqual({
      before: { days: 2, total: 45, average: 22.5 },
      after: { days: 3, total: 40, average: 13.3 },
      all: { days: 5, total: 85, average: 17 },
      difference: -9.2,
      complete: true,
    });
    await expect(planDay(me.id, { availableMinutes: 100, taskIds: [t30] }, { now: new Date("2026-12-06T03:00:00Z") })).rejects.toMatchObject({
      code: "NO_ACTIVE_RUN",
    });
  });

  it("지난 날짜는 확정할 수 없고 다음 계획 때 누락(missed)으로 남는다 (값을 채우지 않음)", async () => {
    await startRun(me.id, { now: at(D[0]) });
    const d1 = await planDay(me.id, { availableMinutes: 100, taskIds: [t60] }, { now: at(D[0]) });
    await expect(recordDay(me.id, d1.id, {}, { now: at(D[1]) })).rejects.toMatchObject({ code: "NOT_OBSERVED_DATE" });
    const again = await planDay(me.id, { availableMinutes: 100, taskIds: [t60] }, { now: at(D[1]) });
    expect(again).toMatchObject({ dayNumber: 1, observedDate: D[1] });
    const { rows } = await getPool().query("select status, actual_minutes, metric_value from daily_observations where id = $1", [d1.id]);
    expect(rows[0]).toEqual({ status: "missed", actual_minutes: null, metric_value: null });
  });

  it("진행 중 타이머가 있으면 확정 불가, 다른 사람의 할 일·기록은 404", async () => {
    await startRun(me.id, { now: at(D[0]) });
    setActor(other);
    const oPlan = (await call(plansRoute.POST, { body: basePlan })).json.id;
    const oTask = (await call(tasksRoute.POST, { body: { planId: oPlan, title: "남의 할 일", priority: "low", estimatedMinutes: 10 } })).json.id;
    setActor(me);
    await expect(planDay(me.id, { availableMinutes: 100, taskIds: [t60, oTask] }, { now: at(D[0]) })).rejects.toMatchObject({ status: 404 });
    expect(await count("daily_observations")).toBe(0);
    const d1 = await planDay(me.id, { availableMinutes: 100, taskIds: [t60] }, { now: at(D[0]) });
    await expect(recordDay(other.id, d1.id, {}, { now: at(D[0]) })).rejects.toMatchObject({ status: 404 });
    // API 경로도: 다른 사용자 세션으로 확정 시도 → 404
    setActor(other);
    expect((await call(labRecordRoute.POST, { params: { id: d1.id }, body: {} })).status).toBe(404);
    setActor(me);
    await getPool().query(
      "insert into execution_logs (user_id, task_id, started_at) values ($1, $2, $3)",
      [me.id, t60, new Date(`${D[0]}T09:00:00+09:00`)],
    );
    await expect(recordDay(me.id, d1.id, {}, { now: at(D[0]) })).rejects.toMatchObject({ code: "TIMER_RUNNING" });
  });

  it("API 는 날짜·차수·실제 시간·사용자 값을 본문으로 받지 않는다 (400)", async () => {
    await startRun(me.id);
    for (const extra of [{ observedDate: "2026-12-01" }, { dayNumber: 3 }, { userId: other.id }, { plannedMinutes: 1 }]) {
      const r = await call(labDaysRoute.POST, { body: { availableMinutes: 100, taskIds: [t60], ...extra } });
      expect(r.status).toBe(400);
    }
    const r = await call(labRecordRoute.POST, { params: { id: "00000000-0000-4000-8000-000000000000" }, body: { actualMinutes: 1 } });
    expect(r.status).toBe(400);
    expect(await count("daily_observations")).toBe(0);
  });
});
