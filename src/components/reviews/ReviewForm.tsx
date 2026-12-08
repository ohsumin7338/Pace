"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { api, ApiError, fieldErrors } from "@/lib/api-client";

export function ReviewForm({ planId, from, to }: { planId: string; from?: string | null; to?: string | null }) {
  const router = useRouter();
  const [v, setV] = useState({ wentWell: "", difficulties: "", improvement: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      const r = await api<{ id: string }>("/api/reviews", {
        body: { planId, ...(from ? { periodStart: from } : {}), ...(to ? { periodEnd: to } : {}), ...v },
      });
      router.push(`/reviews/${r.id}`);
      router.refresh();
    } catch (err) {
      setErrors(fieldErrors(err));
      setMsg(err instanceof ApiError ? err.message : "저장하지 못했습니다.");
      setBusy(false);
    }
  }
  const field = (k: keyof typeof v, label: string, hint: string, max: number) => (
    <div>
      <label htmlFor={k} className="field-label">{label} *</label>
      <textarea id={k} className="textarea" value={v[k]} maxLength={max} onChange={(e) => setV((s) => ({ ...s, [k]: e.target.value }))} aria-describedby={`${k}-hint`} />
      <p id={`${k}-hint`} className="field-hint">{hint}</p>
      {errors[k] && <p className="mt-1 text-xs text-danger">{errors[k]}</p>}
    </div>
  );
  return (
    <form onSubmit={submit} className="card space-y-4 p-5" noValidate>
      {field("wentWell", "잘된 점", "실제 기록과 집계를 보고 잘 진행된 점", 2000)}
      {field("difficulties", "어려웠던 점", "막힘 사유·시간 차이에서 드러난 어려움", 2000)}
      {field("improvement", "개선점 한 가지", "다음 계획에 실제로 반영할 수 있는 구체적인 한 가지", 1000)}
      {msg && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{msg}</p>}
      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={busy}><Save className="size-4" aria-hidden /> {busy ? "저장 중…" : "회고 저장"}</button>
      </div>
    </form>
  );
}
