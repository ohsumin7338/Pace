"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Save } from "lucide-react";
import { api, ApiError, fieldErrors } from "@/lib/api-client";
import { computeActualMinutes, formatMinutes, fromKstLocalInput, toKstLocalInput } from "@/lib/time";

type TaskOpt = { id: string; title: string; planTitle: string };

export function LogForm({ tasks, fixedTaskId, nowIso, onDone }: { tasks?: TaskOpt[]; fixedTaskId?: string; nowIso: string; onDone?: () => void }) {
  const router = useRouter();
  const now = new Date(nowIso);
  const [taskId, setTaskId] = useState(fixedTaskId ?? "");
  const [start, setStart] = useState(toKstLocalInput(new Date(now.getTime() - 60 * 60000)));
  const [end, setEnd] = useState(toKstLocalInput(now));
  const [brk, setBrk] = useState<number | "">(0);
  const [blocker, setBlocker] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ok, setOk] = useState<string | null>(null);

  const preview = useMemo(() => {
    if (!start || !end) return null;
    const s = fromKstLocalInput(start);
    const e = fromKstLocalInput(end);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
    if (e <= s) return { error: "종료 시각이 시작 시각보다 늦어야 합니다." };
    return { minutes: computeActualMinutes(s, e, brk === "" ? 0 : brk) };
  }, [start, end, brk]);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setMsg(null);
    setOk(null);
    setErrors({});
    try {
      const saved = await api<{ actualMinutes: number }>("/api/logs", {
        body: {
          taskId,
          startedAt: fromKstLocalInput(start).toISOString(),
          endedAt: fromKstLocalInput(end).toISOString(),
          breakMinutes: brk === "" ? 0 : brk,
          blockerReason: blocker.trim() || null,
          memo,
        },
      });
      setOk(`저장했습니다 · 서버 계산 실제 시간 ${saved.actualMinutes}분`);
      setBlocker("");
      setMemo("");
      router.refresh();
      onDone?.();
    } catch (e) {
      setErrors(fieldErrors(e));
      setMsg(e instanceof ApiError ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const err = (k: string) => (errors[k] ? <p className="mt-1 text-xs text-danger">{errors[k]}</p> : null);

  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-label="실행 기록 직접 입력">
      {!fixedTaskId && (
        <div>
          <label htmlFor="log-task" className="field-label">할 일 *</label>
          <select id="log-task" className="input" value={taskId} onChange={(e) => setTaskId(e.target.value)} required>
            <option value="">할 일을 선택하세요</option>
            {tasks?.map((t) => (
              <option key={t.id} value={t.id}>[{t.planTitle}] {t.title}</option>
            ))}
          </select>
          {err("taskId")}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="log-start" className="field-label">시작 시각 *</label>
          <input id="log-start" type="datetime-local" className="input num" value={start} onChange={(e) => setStart(e.target.value)} required />
          {err("startedAt")}
        </div>
        <div>
          <label htmlFor="log-end" className="field-label">종료 시각 *</label>
          <input id="log-end" type="datetime-local" className="input num" value={end} onChange={(e) => setEnd(e.target.value)} required />
          {err("endedAt")}
        </div>
        <div>
          <label htmlFor="log-break" className="field-label">휴식(분)</label>
          <input id="log-break" type="number" min={0} max={1440} step={1} inputMode="numeric" className="input num" value={brk} onChange={(e) => setBrk(e.target.value === "" ? "" : Number(e.target.value))} />
          {err("breakMinutes")}
        </div>
      </div>
      <p className="text-xs text-muted" aria-live="polite">
        시각은 한국 시간 기준입니다. 실제 소요 시간 = (종료 − 시작, 초 단위 버림) − 휴식, 서버가 다시 계산해 저장합니다.
        {preview && ("error" in preview ? <span className="ml-1 text-danger">{preview.error}</span> : <span className="ml-1 font-medium text-ink">예상 저장값: {preview.minutes}분 ({formatMinutes(preview.minutes)})</span>)}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="log-blocker" className="field-label">막힘 사유</label>
          <input id="log-blocker" className="input" value={blocker} onChange={(e) => setBlocker(e.target.value)} maxLength={500} placeholder="막힌 점이 없었다면 비워 두세요" />
          {err("blockerReason")}
        </div>
        <div>
          <label htmlFor="log-memo" className="field-label">실행 메모</label>
          <input id="log-memo" className="input" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={2000} />
        </div>
      </div>
      {msg && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{msg}</p>}
      {ok && <p role="status" className="rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary">{ok}</p>}
      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={busy || !taskId}>
          <Save className="size-4" aria-hidden /> {busy ? "저장 중…" : "실행 기록 저장"}
        </button>
      </div>
    </form>
  );
}
