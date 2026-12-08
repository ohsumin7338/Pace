"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Lightbulb, Save } from "lucide-react";
import { api, ApiError, fieldErrors } from "@/lib/api-client";
import { PLAN_STATUS_LABEL, PLAN_STATUSES, PRIORITIES, PRIORITY_LABEL } from "@/lib/validation";

export type PlanFormValues = {
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  priority: string;
  successCriteria: string;
  estimatedMinutes: number;
  status?: string;
};

type Props =
  | { mode: "create"; initial: PlanFormValues; fromReview?: { id: string; improvement: string; planTitle: string } }
  | { mode: "edit"; planId: string; revision: number; initial: PlanFormValues };

export function PlanForm(props: Props) {
  const router = useRouter();
  const [v, setV] = useState<PlanFormValues>(props.initial);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof PlanFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV((s) => ({ ...s, [k]: k === "estimatedMinutes" ? (e.target.value === "" ? ("" as unknown as number) : Number(e.target.value)) : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      if (props.mode === "create") {
        const { status: _s, ...body } = v;
        const created = await api<{ id: string }>("/api/plans", {
          body: { ...body, ...(props.fromReview ? { fromReviewId: props.fromReview.id } : {}) },
        });
        router.push(`/plans/${created.id}`);
      } else {
        const changed: Record<string, unknown> = {};
        for (const k of Object.keys(v) as (keyof PlanFormValues)[]) if (v[k] !== props.initial[k]) changed[k] = v[k];
        await api(`/api/plans/${props.planId}`, {
          method: "PATCH",
          body: { expectedRevision: props.revision, ...changed, ...(note.trim() ? { changeNote: note.trim() } : {}) },
        });
        router.push(`/plans/${props.planId}`);
      }
      router.refresh();
    } catch (err) {
      setErrors(fieldErrors(err));
      setMsg(err instanceof ApiError ? err.message : "저장하지 못했습니다.");
      setBusy(false);
    }
  }

  const err = (k: string) =>
    errors[k] ? (
      <p id={`${k}-err`} className="mt-1 text-xs text-danger">
        {errors[k]}
      </p>
    ) : null;
  const aria = (k: string) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-err` } : {});

  return (
    <form onSubmit={submit} className="card space-y-5 p-5 md:p-6" noValidate>
      {props.mode === "create" && props.fromReview && (
        <div className="rounded-lg border border-accent bg-accent/30 p-3" data-testid="carried-improvement">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary-dark">
            <Lightbulb className="size-4" aria-hidden /> 회고 개선점 반영 — {props.fromReview.planTitle}
          </p>
          <p className="mt-1 text-sm">{props.fromReview.improvement}</p>
          <p className="mt-1 text-xs text-muted">저장하면 이 회고와 새 계획이 DB 에서 연결됩니다. 개선점을 성공 기준이나 설명에 구체적으로 반영하세요.</p>
        </div>
      )}
      <div>
        <label htmlFor="title" className="field-label">계획명 *</label>
        <input id="title" className="input" value={v.title} onChange={set("title")} maxLength={120} required {...aria("title")} />
        {err("title")}
      </div>
      <div>
        <label htmlFor="description" className="field-label">설명</label>
        <textarea id="description" className="textarea" value={v.description} onChange={set("description")} maxLength={2000} {...aria("description")} />
        {err("description")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="startDate" className="field-label">시작일 *</label>
          <input id="startDate" type="date" className="input num" value={v.startDate} onChange={set("startDate")} required {...aria("startDate")} />
          {err("startDate")}
        </div>
        <div>
          <label htmlFor="endDate" className="field-label">종료일 *</label>
          <input id="endDate" type="date" className="input num" value={v.endDate} onChange={set("endDate")} required {...aria("endDate")} />
          {err("endDate")}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="priority" className="field-label">우선순위 *</label>
          <select id="priority" className="input" value={v.priority} onChange={set("priority")}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="estimatedMinutes" className="field-label">예상 시간(분) *</label>
          <input
            id="estimatedMinutes"
            type="number"
            inputMode="numeric"
            min={0}
            max={100000}
            step={1}
            className="input num"
            value={Number.isNaN(v.estimatedMinutes) ? "" : v.estimatedMinutes}
            onChange={set("estimatedMinutes")}
            required
            {...aria("estimatedMinutes")}
          />
          <p className="field-hint">정수 분 단위. 예: 10시간 = 600</p>
          {err("estimatedMinutes")}
        </div>
      </div>
      <div>
        <label htmlFor="successCriteria" className="field-label">성공 기준 *</label>
        <textarea
          id="successCriteria"
          className="textarea"
          value={v.successCriteria}
          onChange={set("successCriteria")}
          maxLength={1000}
          placeholder="무엇이 되면 이 계획이 성공인지 측정 가능하게 적어 주세요"
          {...aria("successCriteria")}
        />
        {err("successCriteria")}
      </div>
      {props.mode === "edit" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="status" className="field-label">상태</label>
            <select id="status" className="input" value={v.status} onChange={set("status")}>
              {PLAN_STATUSES.map((s) => (
                <option key={s} value={s}>{PLAN_STATUS_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="changeNote" className="field-label">수정 사유 (선택)</label>
            <input id="changeNote" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </div>
        </div>
      )}
      {props.mode === "edit" && (
        <p className="rounded-lg bg-bg px-3 py-2 text-xs text-muted">
          저장하면 현재 값이 바뀌고 revision {props.revision + 1} 이 수정 이력에 추가됩니다. 최초 계획(revision 1)은 변경되지 않습니다.
        </p>
      )}
      {msg && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {msg}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={() => router.back()}>취소</button>
        <button type="submit" className="btn-primary" disabled={busy}>
          <Save className="size-4" aria-hidden /> {busy ? "저장 중…" : props.mode === "create" ? "계획 저장" : "수정 저장"}
        </button>
      </div>
    </form>
  );
}
