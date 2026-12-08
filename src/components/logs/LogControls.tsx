"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Pencil, Play, Square, Trash2, X } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { formatMinutes, fromKstLocalInput, toKstLocalInput } from "@/lib/time";

/** 타이머 시작: 시작 시각을 즉시 서버 DB 에 기록 (새로고침해도 유지) */
export function StartTimerButton({ taskId, disabled }: { taskId: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        className="btn-secondary btn-sm"
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            await api("/api/logs", { body: { taskId, startedAt: new Date().toISOString() } });
            router.refresh();
          } catch (e) {
            setMsg(e instanceof ApiError ? e.message : "타이머를 시작하지 못했습니다.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Play className="size-3.5" aria-hidden /> 타이머 시작
      </button>
      {msg && <span role="alert" className="mt-1 text-xs text-danger">{msg}</span>}
    </span>
  );
}

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (now === null) return null;
  return <span className="num">{formatMinutes(Math.max(0, Math.floor((now - new Date(since).getTime()) / 60000)))} 경과</span>;
}

export function RunningTimer({ log }: { log: { id: string; startedAt: string; taskTitle?: string } }) {
  const router = useRouter();
  const [blocker, setBlocker] = useState("");
  const [memo, setMemo] = useState("");
  const [brk, setBrk] = useState<number | "">(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="rounded-lg border border-primary/30 bg-primary-soft/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">
          <span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-primary align-middle" aria-hidden />
          {log.taskTitle ?? "진행 중인 실행"}
        </span>
        <span className="text-xs text-muted">시작 {toKstLocalInput(log.startedAt).replace("T", " ")} · <Elapsed since={log.startedAt} /></span>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_100px_auto]">
        <label className="sr-only" htmlFor={`b-${log.id}`}>막힘 사유</label>
        <input id={`b-${log.id}`} className="input h-9" placeholder="막힘 사유 (선택)" value={blocker} onChange={(e) => setBlocker(e.target.value)} maxLength={500} />
        <label className="sr-only" htmlFor={`m-${log.id}`}>실행 메모</label>
        <input id={`m-${log.id}`} className="input h-9" placeholder="실행 메모 (선택)" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={2000} />
        <label className="sr-only" htmlFor={`k-${log.id}`}>휴식(분)</label>
        <input id={`k-${log.id}`} className="input h-9 num" type="number" min={0} placeholder="휴식(분)" value={brk} onChange={(e) => setBrk(e.target.value === "" ? "" : Number(e.target.value))} />
        <button
          type="button"
          className="btn-primary h-9"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              await api(`/api/logs/${log.id}/stop`, { body: { blockerReason: blocker.trim() || null, memo, breakMinutes: brk === "" ? 0 : brk } });
              router.refresh();
            } catch (e) {
              setMsg(e instanceof ApiError ? e.message : "종료하지 못했습니다.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Square className="size-3.5" aria-hidden /> 종료·저장
        </button>
      </div>
      {msg && <p role="alert" className="mt-1 text-xs text-danger">{msg}</p>}
    </div>
  );
}

type LogLite = { id: string; startedAt: string; endedAt: string | null; breakMinutes: number; blockerReason: string | null; memo: string };

export function LogRowActions({ log }: { log: LogLite }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(toKstLocalInput(log.startedAt));
  const [end, setEnd] = useState(log.endedAt ? toKstLocalInput(log.endedAt) : "");
  const [brk, setBrk] = useState<number | "">(log.breakMinutes);
  const [blocker, setBlocker] = useState(log.blockerReason ?? "");
  const [memo, setMemo] = useState(log.memo);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/logs/${log.id}`, {
        method: "PATCH",
        body: {
          startedAt: fromKstLocalInput(start).toISOString(),
          ...(end ? { endedAt: fromKstLocalInput(end).toISOString() } : {}),
          breakMinutes: brk === "" ? 0 : brk,
          blockerReason: blocker.trim() || null,
          memo,
        },
      });
      setEditing(false);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "수정하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!window.confirm("이 실행 기록을 삭제할까요? 실제 시간 집계에서 제외됩니다.")) return;
    setBusy(true);
    try {
      await api(`/api/logs/${log.id}`, { method: "DELETE" });
      router.refresh();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "삭제하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  if (!editing)
    return (
      <span className="inline-flex flex-col items-end">
        <span className="flex gap-1">
          <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(true)} aria-label="실행 기록 수정"><Pencil className="size-3.5" aria-hidden /></button>
          <button type="button" className="btn-ghost btn-sm text-danger" onClick={remove} disabled={busy} aria-label="실행 기록 삭제"><Trash2 className="size-3.5" aria-hidden /></button>
        </span>
        {msg && <span role="alert" className="text-xs text-danger">{msg}</span>}
      </span>
    );
  return (
    <div className="mt-2 w-full space-y-2 rounded-lg border border-line bg-bg p-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-muted">시작<input type="datetime-local" className="input h-9 num" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="text-xs text-muted">종료<input type="datetime-local" className="input h-9 num" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <label className="text-xs text-muted">휴식(분)<input type="number" min={0} className="input h-9 num" value={brk} onChange={(e) => setBrk(e.target.value === "" ? "" : Number(e.target.value))} /></label>
        <label className="text-xs text-muted sm:col-span-1">막힘 사유<input className="input h-9" value={blocker} onChange={(e) => setBlocker(e.target.value)} maxLength={500} /></label>
        <label className="text-xs text-muted sm:col-span-2">메모<input className="input h-9" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={2000} /></label>
      </div>
      {msg && <p role="alert" className="text-xs text-danger">{msg}</p>}
      <div className="flex justify-end gap-1">
        <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(false)}><X className="size-3.5" aria-hidden /> 취소</button>
        <button type="button" className="btn-primary btn-sm" onClick={save} disabled={busy}>저장</button>
      </div>
    </div>
  );
}
