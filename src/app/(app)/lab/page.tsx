import { Suspense } from "react";
import { LoadingBlock, PageHeader, Section } from "@/components/ui/page";
import { formatDateTime } from "@/lib/time";
import { getLab, maxPlannedAfter, selectableTasks } from "@/server/observation";
import { requirePageUser } from "@/server/session";
import { ChangeRuleForm, PlanDayForm, RecordDayForm, StartRunButton } from "@/components/lab/LabForms";

export const metadata = { title: "5일 관찰 LAB" };

const f1 = (n: number | null) => (n === null ? "—" : n.toFixed(1));
const statusLabel = { planned: "계획 확정", recorded: "기록 확정", missed: "누락(당일 미확정)" } as const;

export default function LabPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="5일 관찰 LAB" description="가용 시간의 20%를 여유로 남기면 계획과 실제의 차이가 줄어드는지 5일 동안 직접 기록합니다." />
      <Suspense fallback={<LoadingBlock />}>
        <Lab />
      </Suspense>
    </div>
  );
}

async function Lab() {
  const user = await requirePageUser();
  const [lab, options] = await Promise.all([getLab(user.id), selectableTasks(user.id)]);
  const d = lab.definition;
  const recordedCount = lab.days.filter((x) => x.status === "recorded").length;
  const upcomingDay = recordedCount + 1;
  const ruleVersion = upcomingDay >= 3 ? 2 : 1;

  return (
    <>
      <Section title="관찰 설계 (시작 후 고정)">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2"><dt className="text-xs text-muted">질문</dt><dd className="mt-0.5 font-medium">{d.question}</dd></div>
          <div><dt className="text-xs text-muted">지표 · 단위</dt><dd className="mt-0.5">{d.metricName} · {d.unit}</dd></div>
          <div><dt className="text-xs text-muted">날짜 기준</dt><dd className="mt-0.5">Asia/Seoul, 한 주는 월요일 시작</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-muted">계산식</dt><dd className="mt-0.5">{d.metricFormula}</dd></div>
          <div><dt className="text-xs text-muted">변경 전 규칙 (1·2일차)</dt><dd className="mt-0.5">{d.ruleBefore}</dd></div>
          <div><dt className="text-xs text-muted">변경 후 규칙 (3~5일차)</dt><dd className="mt-0.5">{d.ruleAfter}</dd></div>
          <div><dt className="text-xs text-muted">누락</dt><dd className="mt-0.5">{d.missingPolicy}</dd></div>
          <div><dt className="text-xs text-muted">중복</dt><dd className="mt-0.5">{d.duplicatePolicy}</dd></div>
          <div><dt className="text-xs text-muted">이상치</dt><dd className="mt-0.5">{d.outlierPolicy}</dd></div>
          <div><dt className="text-xs text-muted">반올림</dt><dd className="mt-0.5">{d.roundingPolicy}</dd></div>
        </dl>
        {lab.run && (
          <p className="mt-3 text-xs text-muted">
            시작: {formatDateTime(lab.run.startedAt)} (시작일 {lab.run.startDate}) · 상태: {lab.run.status === "completed" ? "5일 완료" : "진행 중"}
          </p>
        )}
      </Section>

      <Section title={`오늘 할 일 · ${lab.today}`}>
        {lab.next === "start" && (
          <div className="space-y-2 text-sm">
            <p>시작하면 위 설계가 고정되고, 오늘(서버 기준 {lab.today})부터 하루에 한 차수씩 기록합니다. 날짜는 서버 시각으로만 정해집니다.</p>
            <StartRunButton />
          </div>
        )}
        {lab.next === "plan" && (
          <PlanDayForm
            dayNumber={upcomingDay}
            ruleVersion={ruleVersion}
            tasks={options}
          />
        )}
        {lab.next === "record" && lab.preview && (
          <RecordDayForm
            dayId={lab.days.find((x) => x.status === "planned")!.id}
            dayNumber={upcomingDay}
            planned={lab.preview.planned}
            actual={lab.preview.actual}
            logs={lab.preview.logs}
            running={lab.preview.running}
          />
        )}
        {lab.next === "change_rule" && <ChangeRuleForm before={d.ruleBefore} after={d.ruleAfter} />}
        {lab.next === "wait" && <p className="text-sm text-muted">오늘 기록은 끝났습니다. 다음 차수는 내일(Asia/Seoul) 계획할 수 있습니다.</p>}
        {lab.next === "done" && <p className="text-sm font-semibold text-primary">5일 관찰 기록이 모두 확정되었습니다.</p>}
        {ruleVersion === 2 && lab.next === "plan" && (
          <p className="mt-2 text-xs text-muted">예: 가용 300분이면 계획 합계는 {maxPlannedAfter(300)}분 이하여야 합니다.</p>
        )}
      </Section>

      <Section title="일별 기록">
        {lab.days.length === 0 ? (
          <p className="text-sm text-muted">아직 기록이 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="lab-days">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="py-2 pr-3">차수</th><th className="pr-3">날짜</th><th className="pr-3">규칙</th><th className="pr-3 text-right">가용</th>
                  <th className="pr-3 text-right">예상 합계</th><th className="pr-3 text-right">실제 합계</th><th className="pr-3 text-right">오차(분)</th><th>상태</th>
                </tr>
              </thead>
              <tbody>
                {lab.days.map((x) => (
                  <tr key={x.id} className="border-b border-line/60">
                    <td className="py-2 pr-3">{x.dayNumber}일차</td>
                    <td className="num pr-3">{x.observedDate}</td>
                    <td className="pr-3">{x.ruleVersion === 1 ? "변경 전" : "변경 후(80%)"}</td>
                    <td className="num pr-3 text-right">{x.availableMinutes}</td>
                    <td className="num pr-3 text-right">{x.plannedMinutes}</td>
                    <td className="num pr-3 text-right">{x.actualMinutes ?? "—"}</td>
                    <td className="num pr-3 text-right font-semibold">{x.metricValue ?? "—"}</td>
                    <td className="text-xs text-muted">{statusLabel[x.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {lab.ruleChange && (
          <p className="mt-3 text-xs text-muted">
            규칙 변경 기록: {formatDateTime(lab.ruleChange.changedAt)} · 이유: {lab.ruleChange.reason}
          </p>
        )}
      </Section>

      {lab.summary && (
        <Section title="요약 (기록 확정된 날만)" description="평균·차이는 소수점 첫째 자리. 변화량 = 변경 후 평균 − 변경 전 평균 (음수면 오차가 줄어듦).">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="lab-summary">
            {(
              [
                ["변경 전 (1·2일차)", lab.summary.before],
                ["변경 후 (3~5일차)", lab.summary.after],
                ["전체", lab.summary.all],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-lg bg-bg px-3 py-2">
                <dt className="text-xs text-muted">{k} · {v.days}일</dt>
                <dd className="num text-lg font-semibold">평균 {f1(v.average)}분</dd>
                <dd className="num text-xs text-muted">합계 {v.total}분</dd>
              </div>
            ))}
            <div className="rounded-lg bg-primary-soft px-3 py-2">
              <dt className="text-xs text-muted">변화량 (후 − 전)</dt>
              <dd className="num text-lg font-semibold text-primary">{lab.summary.difference === null ? "—" : `${lab.summary.difference > 0 ? "+" : ""}${f1(lab.summary.difference)}분`}</dd>
            </div>
          </dl>
          {!lab.summary.complete && <p className="mt-3 text-xs text-muted">아직 5일이 모두 확정되지 않았습니다. 결론은 5일 기록이 끝난 뒤 본인이 판단합니다.</p>}
        </Section>
      )}
    </>
  );
}
