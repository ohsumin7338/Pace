import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ZodError } from "zod";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Columns3, List, Plus, Search, X } from "lucide-react";
import { AutoSubmitSelect } from "@/components/tasks/AutoSubmit";
import { CompleteToggle } from "@/components/tasks/TaskActions";
import { BlockedBadge, DelayBadge, PriorityBadge, StatusBadge, TagChip } from "@/components/ui/badges";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/ui/page";
import { formatDate, formatMinutes } from "@/lib/time";
import { PRIORITIES, PRIORITY_LABEL, TASK_SORT_KEYS, TASK_SORT_LABEL, TASK_STATUS_LABEL, TASK_STATUSES } from "@/lib/validation";
import { flatParams, qs, type SP } from "@/server/page-utils";
import { listPlans } from "@/server/plans";
import { listTags, listTasks, type TaskDto } from "@/server/tasks";
import { requirePageUser } from "@/server/session";

export const metadata = { title: "할 일" };

export default function TasksPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader
        title="할 일"
        description="모든 할 일은 계획에 연결됩니다. 검색·필터·정렬은 서버(PostgreSQL)에서 처리합니다."
        actions={<Link href="/tasks/new" className="btn-primary"><Plus className="size-4" aria-hidden /> 할 일 추가</Link>}
      />
      <Suspense fallback={<LoadingBlock />}>
        <Tasks searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const ORDER_LABEL: Record<string, Record<string, string>> = {
  dueDate: { asc: "빠른 날짜 먼저", desc: "늦은 날짜 먼저" },
  priority: { asc: "낮음 → 높음", desc: "높음 → 낮음" },
  createdAt: { asc: "오래된 순", desc: "최신 순" },
  estimatedMinutes: { asc: "짧은 순", desc: "긴 순" },
  title: { asc: "가나다·ABC 순", desc: "역순" },
};

async function Tasks({ searchParams }: { searchParams: SP }) {
  const user = await requirePageUser();
  await connection();
  const sp = await flatParams(searchParams);
  const view = sp.view === "kanban" ? "kanban" : "list";
  const { view: _v, ...query } = sp;
  const safeList = async () => {
    try {
      return { r: await listTasks(user.id, query), invalid: false };
    } catch (e) {
      if (!(e instanceof ZodError)) throw e;
      return { r: await listTasks(user.id, {}), invalid: true };
    }
  };
  const [{ r: result, invalid }, plans, tags] = await Promise.all([safeList(), listPlans(user.id), listTags(user.id)]);
  const q = result.query;
  const base = { ...query };
  const toggleOrder = qs({ ...base, sort: q.sort, order: q.order === "asc" ? "desc" : "asc", view });
  const hasFilter = Boolean(q.q || q.planId || q.status || q.priority || q.tag || q.dueFrom || q.dueTo || q.overdue);

  return (
    <div className="space-y-4">
      <form method="get" action="/tasks" className="card space-y-3 p-4" role="search" aria-label="할 일 검색·필터·정렬">
        <input type="hidden" name="view" value={view} />
        <div className="flex gap-2">
          <label htmlFor="q" className="sr-only">검색어 (제목·설명·태그)</label>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input id="q" name="q" defaultValue={q.q ?? ""} className="input pl-9" placeholder="제목·설명·태그 검색" maxLength={100} />
          </div>
          <button type="submit" className="btn-primary">적용</button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Sel name="planId" label="계획" value={q.planId} options={plans.map((p) => [p.id, p.title])} />
          <Sel name="status" label="상태" value={q.status} options={TASK_STATUSES.map((s) => [s, TASK_STATUS_LABEL[s]])} />
          <Sel name="priority" label="우선순위" value={q.priority} options={PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]])} />
          <Sel name="tag" label="태그" value={q.tag} options={tags.map((t) => [t.name, `#${t.name} (${t.count})`])} />
          <Sel name="overdue" label="지연 여부" value={q.overdue} options={[["true", "지연만"], ["false", "지연 제외"]]} />
          <div>
            <label htmlFor="dueFrom" className="text-[11px] text-muted">마감일 From</label>
            <input id="dueFrom" type="date" name="dueFrom" defaultValue={q.dueFrom ?? ""} className="input h-9 num" />
          </div>
          <div>
            <label htmlFor="dueTo" className="text-[11px] text-muted">마감일 To</label>
            <input id="dueTo" type="date" name="dueTo" defaultValue={q.dueTo ?? ""} className="input h-9 num" />
          </div>
          <div className="flex gap-1">
            <div className="min-w-0 flex-1">
              <label htmlFor="sort" className="text-[11px] text-muted">정렬 기준</label>
              <AutoSubmitSelect id="sort" name="sort" defaultValue={q.sort} className="input h-9">
                {TASK_SORT_KEYS.map((k) => (
                  <option key={k} value={k}>{TASK_SORT_LABEL[k]}</option>
                ))}
              </AutoSubmitSelect>
            </div>
            <div>
              <label htmlFor="order" className="text-[11px] text-muted">방향</label>
              <AutoSubmitSelect id="order" name="order" defaultValue={q.order} className="input h-9 w-20">
                <option value="asc">오름</option>
                <option value="desc">내림</option>
              </AutoSubmitSelect>
            </div>
          </div>
        </div>
      </form>

      {invalid && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          주소의 검색 조건 중 올바르지 않은 값이 있어 조건 없이 전체 목록을 표시합니다.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted" aria-live="polite" data-testid="sort-state">
          <strong className="num text-ink">{result.items.length}</strong>건 · 정렬:{" "}
          <strong className="text-ink">{TASK_SORT_LABEL[q.sort]} {q.order === "asc" ? "오름차순" : "내림차순"}</strong>
          <span className="text-xs"> ({ORDER_LABEL[q.sort][q.order]}, 같은 값은 생성 시각 → ID 오름차순)</span>
        </p>
        <div className="flex items-center gap-1">
          {hasFilter && (
            <Link href={`/tasks${qs({ view })}`} className="btn-ghost btn-sm"><X className="size-3.5" aria-hidden /> 필터 초기화</Link>
          )}
          <Link href={`/tasks${toggleOrder}`} className="btn-ghost btn-sm" aria-label="정렬 방향 바꾸기">
            {q.order === "asc" ? <ArrowUpNarrowWide className="size-4" aria-hidden /> : <ArrowDownWideNarrow className="size-4" aria-hidden />}
            방향 전환
          </Link>
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          <Link href={`/tasks${qs({ ...base, view: "list" })}`} aria-current={view === "list" ? "page" : undefined} className={`btn-sm btn ${view === "list" ? "bg-primary-soft text-primary" : "text-muted"}`}>
            <List className="size-4" aria-hidden /> 리스트
          </Link>
          <Link href={`/tasks${qs({ ...base, view: "kanban" })}`} aria-current={view === "kanban" ? "page" : undefined} className={`btn-sm btn ${view === "kanban" ? "bg-primary-soft text-primary" : "text-muted"}`}>
            <Columns3 className="size-4" aria-hidden /> 칸반
          </Link>
        </div>
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          title={hasFilter ? "조건에 맞는 할 일이 없습니다" : "할 일이 없습니다"}
          description={plans.length === 0 ? "먼저 계획을 만들어야 할 일을 추가할 수 있습니다." : undefined}
          action={plans.length === 0 ? <Link href="/plans/new" className="btn-primary btn-sm">계획 추가</Link> : <Link href="/tasks/new" className="btn-primary btn-sm">할 일 추가</Link>}
        />
      ) : view === "kanban" ? (
        <div className="grid gap-4 md:grid-cols-3">
          {TASK_STATUSES.map((s) => {
            const col = result.items.filter((t) => t.status === s);
            return (
              <section key={s} className="rounded-xl bg-line/30 p-3" aria-label={`${TASK_STATUS_LABEL[s]} 열`}>
                <h2 className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">
                  {TASK_STATUS_LABEL[s]} <span className="num text-xs text-muted">{col.length}</span>
                </h2>
                <ul className="space-y-2">
                  {col.map((t) => (
                    <li key={t.id} className="card p-3">
                      <TaskSummary t={t} />
                      <div className="mt-2"><CompleteToggle taskId={t.id} status={t.status} completionCycle={t.completionCycle} /></div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <ul className="card divide-y divide-line" data-testid="task-list">
          {result.items.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="task-row">
              <div className="min-w-0 flex-1">
                <TaskSummary t={t} />
              </div>
              <CompleteToggle taskId={t.id} status={t.status} completionCycle={t.completionCycle} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskSummary({ t }: { t: TaskDto }) {
  return (
    <>
      <Link href={`/tasks/${t.id}`} className={`font-medium hover:underline ${t.status === "done" ? "text-muted line-through decoration-muted/40" : ""}`} data-testid="task-title">
        {t.title}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <StatusBadge value={t.status} />
        <PriorityBadge value={t.priority} />
        <span className="num">마감 {formatDate(t.dueDate)}</span>
        <span>· 예상 {formatMinutes(t.estimatedMinutes)}</span>
        {t.actualMinutes > 0 && <span>· 실제 {formatMinutes(t.actualMinutes)}</span>}
        {t.isDelayed && <DelayBadge />}
        {t.blockerCount > 0 && <BlockedBadge count={t.blockerCount} />}
        {t.tags.map((g) => <TagChip key={g} name={g} />)}
        <span className="truncate">· {t.planTitle}</span>
      </div>
    </>
  );
}

function Sel({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  return (
    <div>
      <label htmlFor={`f-${name}`} className="text-[11px] text-muted">{label}</label>
      <AutoSubmitSelect id={`f-${name}`} name={name} defaultValue={value ?? ""} className="input h-9">
        <option value="">전체</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </AutoSubmitSelect>
    </div>
  );
}
