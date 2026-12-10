"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api, ApiError } from "@/lib/api-client";

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function run(path: string, body: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      await api(path, { method: "POST", body });
      router.refresh();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "요청에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, msg, run };
}

const Err = ({ msg }: { msg: string | null }) =>
  msg ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{msg}</p> : null;

export function StartRunButton() {
  const { busy, msg, run } = useAction();
  return (
    <div className="space-y-2">
      <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => run("/api/lab/start", {})} data-testid="lab-start">
        {busy ? "시작 중…" : "5일 관찰 시작"}
      </button>
      <Err msg={msg} />
    </div>
  );
}

type Opt = { id: string; title: string; estimatedMinutes: number; planTitle: string };

export function PlanDayForm({ dayNumber, ruleVersion, tasks }: { dayNumber: number; ruleVersion: number; tasks: Opt[] }) {
  const { busy, msg, run } = useAction();
  const [available, setAvailable] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const avail = Number(available);
  const planned = useMemo(() => tasks.filter((t) => picked.includes(t.id)).reduce((a, t) => a + t.estimatedMinutes, 0), [tasks, picked]);
  const limit = ruleVersion === 2 && avail > 0 ? Math.floor(avail * 0.8) : null;
  const over = limit !== null && planned > limit;

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run("/api/lab/days", { availableMinutes: avail, taskIds: picked, notes });
      }}
    >
      <p className="text-sm font-semibold">
        {dayNumber}일차 계획 · {ruleVersion === 1 ? "변경 전 규칙(제한 없음)" : "변경 후 규칙(가용 시간의 80% 이하)"}
      </p>
      <div className="max-w-xs">
        <label htmlFor="lab-avail" className="field-label">오늘 가용 시간(분)</label>
        <input id="lab-avail" type="number" min={1} max={1440} className="input" value={available} onChange={(e) => setAvailable(e.target.value)} />
      </div>
      <fieldset>
        <legend className="field-label">오늘 할 일 선택 (예상 시간은 할 일에 저장된 값)</legend>
        {tasks.length === 0 ? (
          <p className="text-sm text-muted">고를 수 있는 할 일이 없습니다. 먼저 할 일을 만드세요.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
            {tasks.map((t) => (
              <li key={t.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={picked.includes(t.id)}
                    onChange={(e) => setPicked((p) => (e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id)))}
                  />
                  <span className="flex-1">{t.title} <span className="text-xs text-muted">· {t.planTitle}</span></span>
                  <span className="num text-xs text-muted">{t.estimatedMinutes}분</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      <p className={`num text-sm ${over ? "font-semibold text-danger" : "text-muted"}`}>
        예상 합계 {planned}분{limit !== null ? ` / 허용 ${limit}분` : ""}
      </p>
      <div>
        <label htmlFor="lab-notes" className="field-label">메모 (선택)</label>
        <textarea id="lab-notes" className="input" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <Err msg={msg} />
      <button type="submit" className="btn-primary btn-sm" disabled={busy || !(avail > 0) || picked.length === 0 || over} data-testid="lab-plan">
        {busy ? "저장 중…" : `${dayNumber}일차 계획 확정`}
      </button>
    </form>
  );
}

export function RecordDayForm(p: { dayId: string; dayNumber: number; planned: number; actual: number; logs: number; running: number }) {
  const { busy, msg, run } = useAction();
  const [noWork, setNoWork] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <p className="font-semibold">{p.dayNumber}일차 기록 확정 (오늘만 가능)</p>
      <p className="num text-muted">
        예상 합계 {p.planned}분 · 지금까지 실행 기록 {p.logs}건, 실제 합계 {p.actual}분 → 오차 {Math.abs(p.actual - p.planned)}분
      </p>
      <p className="text-xs text-muted">실제 시간은 실행 기록(Do)에서 서버가 계산합니다. 숫자를 직접 입력하지 않습니다.</p>
      {p.running > 0 && <p className="text-xs text-danger">진행 중인 실행 기록 {p.running}건을 먼저 종료하세요.</p>}
      {p.logs === 0 && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={noWork} onChange={(e) => setNoWork(e.target.checked)} /> 오늘 계획한 일을 실제로 하지 않았습니다(실제 0분).
        </label>
      )}
      <Err msg={msg} />
      <button
        type="button"
        className="btn-primary btn-sm"
        disabled={busy || p.running > 0 || (p.logs === 0 && !noWork)}
        onClick={() => run(`/api/lab/days/${p.dayId}/record`, { confirmedNoWork: noWork })}
        data-testid="lab-record"
      >
        {busy ? "확정 중…" : `${p.dayNumber}일차 기록 확정`}
      </button>
    </div>
  );
}

export function ChangeRuleForm({ before, after }: { before: string; after: string }) {
  const { busy, msg, run } = useAction();
  const [reason, setReason] = useState("");
  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run("/api/lab/rule-change", { reason });
      }}
    >
      <p className="font-semibold">규칙 변경 (2일차 기록 뒤, 3일차 전에 한 번만)</p>
      <p className="text-muted">전: {before}</p>
      <p className="text-muted">후: {after}</p>
      <div>
        <label htmlFor="rule-reason" className="field-label">바꾸는 이유 (1·2일차를 보고 본인이 작성)</label>
        <textarea id="rule-reason" className="input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <Err msg={msg} />
      <button type="submit" className="btn-primary btn-sm" disabled={busy || reason.trim().length < 5} data-testid="lab-rule-change">
        {busy ? "기록 중…" : "규칙 변경 기록"}
      </button>
    </form>
  );
}
