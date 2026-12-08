"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { api, ApiError, fieldErrors } from "@/lib/api-client";
import { PRIORITIES, PRIORITY_LABEL } from "@/lib/validation";

export type TaskFormValues = {
  planId: string;
  title: string;
  description: string;
  dueDate: string;
  priority: string;
  estimatedMinutes: number | "";
  tags: string;
  status: string;
};

type Props = {
  plans: { id: string; title: string }[];
  initial: TaskFormValues;
} & ({ mode: "create" } | { mode: "edit"; taskId: string; version: number });

export function TaskForm(props: Props) {
  const router = useRouter();
  const [v, setV] = useState(props.initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof TaskFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV((s) => ({ ...s, [k]: k === "estimatedMinutes" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErrors({});
    const tags = v.tags.split(",").map((t) => t.trim()).filter(Boolean);
    const body = {
      planId: v.planId,
      title: v.title,
      description: v.description,
      dueDate: v.dueDate || null,
      priority: v.priority,
      estimatedMinutes: v.estimatedMinutes === "" ? undefined : v.estimatedMinutes,
      tags,
      ...(v.status !== "done" ? { status: v.status } : {}),
    };
    try {
      if (props.mode === "create") {
        const t = await api<{ id: string }>("/api/tasks", { body });
        router.push(`/tasks/${t.id}`);
      } else {
        await api(`/api/tasks/${props.taskId}`, { method: "PATCH", body: { expectedVersion: props.version, ...body } });
        router.push(`/tasks/${props.taskId}`);
      }
      router.refresh();
    } catch (err) {
      setErrors(fieldErrors(err));
      setMsg(err instanceof ApiError ? err.message : "저장하지 못했습니다.");
      setBusy(false);
    }
  }
  const err = (k: string) => (errors[k] ? <p id={`${k}-err`} className="mt-1 text-xs text-danger">{errors[k]}</p> : null);
  const aria = (k: string) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-err` } : {});

  return (
    <form onSubmit={submit} className="card space-y-5 p-5 md:p-6" noValidate>
      <div>
        <label htmlFor="planId" className="field-label">연결할 계획 *</label>
        <select id="planId" className="input" value={v.planId} onChange={set("planId")} required {...aria("planId")}>
          <option value="">계획을 선택하세요</option>
          {props.plans.map((p) => (
            <option key={p.id} value={p.id}>{p.title}</option>
          ))}
        </select>
        {err("planId")}
      </div>
      <div>
        <label htmlFor="title" className="field-label">제목 *</label>
        <input id="title" className="input" value={v.title} onChange={set("title")} maxLength={200} required {...aria("title")} />
        {err("title")}
      </div>
      <div>
        <label htmlFor="description" className="field-label">상세 내용</label>
        <textarea id="description" className="textarea" value={v.description} onChange={set("description")} maxLength={5000} {...aria("description")} />
        {err("description")}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="dueDate" className="field-label">마감일</label>
          <input id="dueDate" type="date" className="input num" value={v.dueDate} onChange={set("dueDate")} {...aria("dueDate")} />
          <p className="field-hint">한국 날짜 기준. 비우면 마감일 없음</p>
          {err("dueDate")}
        </div>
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
          <input id="estimatedMinutes" type="number" inputMode="numeric" min={0} max={10000} step={1} className="input num" value={v.estimatedMinutes} onChange={set("estimatedMinutes")} required {...aria("estimatedMinutes")} />
          {err("estimatedMinutes")}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tags" className="field-label">태그</label>
          <input id="tags" className="input" value={v.tags} onChange={set("tags")} placeholder="쉼표로 구분 (예: 과제, 코딩)" />
          <p className="field-hint">최대 10개, 각 30자 이하</p>
          {err("tags") || err("tags.0")}
        </div>
        {v.status !== "done" && (
          <div>
            <label htmlFor="status" className="field-label">상태</label>
            <select id="status" className="input" value={v.status} onChange={set("status")}>
              <option value="todo">예정</option>
              <option value="in_progress">진행 중</option>
            </select>
            <p className="field-hint">완료는 목록·상세의 ‘완료’ 버튼으로만 처리합니다</p>
          </div>
        )}
      </div>
      {msg && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{msg}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={() => router.back()}>취소</button>
        <button type="submit" className="btn-primary" disabled={busy}>
          <Save className="size-4" aria-hidden /> {busy ? "저장 중…" : props.mode === "create" ? "할 일 저장" : "수정 저장"}
        </button>
      </div>
    </form>
  );
}
