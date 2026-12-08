"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Check, RotateCcw, Trash2 } from "lucide-react";
import { api, ApiError, newIdempotencyKey } from "@/lib/api-client";

type Props = { taskId: string; status: string; completionCycle: number; compact?: boolean };

/**
 * 완료 / 완료 취소 버튼.
 * - 클릭 1회 = Idempotency-Key 1개. 네트워크 재시도는 같은 키로 전송(서버가 중복을 막음)
 * - expectedCycle 로 늦게 도착한 이전 주기 요청을 서버가 거부
 * - 버튼 비활성화는 UX 보조일 뿐, 중복 방지는 서버·DB 가 담당
 */
export function CompleteToggle({ taskId, status, completionCycle }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);
  const done = status === "done";

  async function run() {
    setMsg(null);
    setBusy(true);
    keyRef.current = keyRef.current ?? newIdempotencyKey();
    try {
      await api(`/api/tasks/${taskId}/${done ? "uncomplete" : "complete"}`, {
        body: { expectedCycle: completionCycle },
        headers: { "Idempotency-Key": keyRef.current },
        retries: 2,
      });
      keyRef.current = null;
      startTransition(() => router.refresh());
    } catch (e) {
      keyRef.current = null;
      setMsg(e instanceof ApiError ? e.message : "처리하지 못했습니다.");
      if (e instanceof ApiError && e.status === 409) startTransition(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  const label = done ? "완료 취소" : "완료";
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={run}
        disabled={busy || pending}
        aria-pressed={done}
        className={done ? "btn-secondary btn-sm" : "btn-primary btn-sm"}
        data-testid={done ? "uncomplete-btn" : "complete-btn"}
      >
        {done ? <RotateCcw className="size-3.5" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
        {label}
      </button>
      {msg && (
        <span role="alert" className="mt-1 max-w-56 text-xs text-danger">
          {msg}
        </span>
      )}
    </span>
  );
}

export function DeleteTaskButton({ taskId, version, title, redirectTo }: { taskId: string; version: number; title: string; redirectTo?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function run() {
    if (!window.confirm(`'${title}' 할 일을 삭제할까요?\n삭제된 할 일은 목록과 회고 집계에서 제외됩니다. (기록은 DB에 삭제 표시로 남습니다)`)) return;
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/tasks/${taskId}?expectedVersion=${version}`, { method: "DELETE" });
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "삭제하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex flex-col items-start">
      <button type="button" onClick={run} disabled={busy} className="btn-danger btn-sm" data-testid="delete-task-btn">
        <Trash2 className="size-3.5" aria-hidden /> 삭제
      </button>
      {msg && <span role="alert" className="mt-1 text-xs text-danger">{msg}</span>}
    </span>
  );
}
