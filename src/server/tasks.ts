import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { getDb, schema, type DbOrTx, type Tx } from "@/db/client";
import { todayKst } from "@/lib/time";
import { taskCreateSchema, taskQuerySchema, taskUpdateSchema, zUuid, type TaskQuery } from "@/lib/validation";
import { conflict, notFound } from "./errors";

const { tasks, plans, tags, taskTags, executionLogs, taskCompletions } = schema;

type TaskRow = typeof tasks.$inferSelect;

export type TaskDto = Omit<TaskRow, "createdAt" | "updatedAt" | "deletedAt" | "completedAt"> & {
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  completedAt: string | null;
  planTitle: string;
  tags: string[];
  actualMinutes: number;
  logCount: number;
  blockerCount: number;
  isDelayed: boolean;
};

/** 지연 판정: 미완료 + 마감일 < 오늘(KST). 오늘 마감은 지연 아님. */
export function isDelayed(t: { status: string; dueDate: string | null }, today: string) {
  return t.status !== "done" && t.dueDate !== null && t.dueDate < today;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

const PRIORITY_RANK = sql`(case ${tasks.priority} when 'high' then 3 when 'medium' then 2 else 1 end)`;

function orderBy(q: TaskQuery): SQL[] {
  const dir = q.order === "desc" ? desc : asc;
  const primary: SQL[] = [];
  switch (q.sort) {
    case "dueDate":
      primary.push(sql`${tasks.dueDate} ${sql.raw(q.order === "desc" ? "desc" : "asc")} nulls last`);
      break;
    case "priority":
      primary.push(dir(PRIORITY_RANK));
      break;
    case "createdAt":
      primary.push(dir(tasks.createdAt));
      break;
    case "estimatedMinutes":
      primary.push(dir(tasks.estimatedMinutes));
      break;
    case "title":
      primary.push(sql`${tasks.title} collate "C" ${sql.raw(q.order === "desc" ? "desc" : "asc")}`);
      break;
  }
  // 보조 정렬: 생성 시각 → 고유 ID (항상 오름차순) 으로 동일 값에서도 순서 고정
  return [...primary, asc(tasks.createdAt), asc(tasks.id)];
}

export async function listTasks(rawQuery: unknown, opts: { today?: string; db?: DbOrTx } = {}) {
  const q = taskQuerySchema.parse(rawQuery);
  const db = opts.db ?? getDb();
  const today = opts.today ?? todayKst();
  const where: SQL[] = [isNull(tasks.deletedAt)];
  if (q.planId) where.push(eq(tasks.planId, q.planId));
  if (q.status) where.push(eq(tasks.status, q.status));
  if (q.priority) where.push(eq(tasks.priority, q.priority));
  if (q.dueFrom) where.push(sql`${tasks.dueDate} >= ${q.dueFrom}`);
  if (q.dueTo) where.push(sql`${tasks.dueDate} <= ${q.dueTo}`);
  if (q.overdue === "true") where.push(sql`${tasks.status} <> 'done' and ${tasks.dueDate} < ${today}`);
  if (q.overdue === "false") where.push(sql`not (${tasks.status} <> 'done' and coalesce(${tasks.dueDate} < ${today}, false))`);
  if (q.tag)
    where.push(
      sql`exists (select 1 from ${taskTags} tt join ${tags} tg on tg.id = tt.tag_id where tt.task_id = ${tasks.id} and lower(tg.name) = lower(${q.tag}))`,
    );
  if (q.q) {
    const like = `%${escapeLike(q.q)}%`;
    where.push(
      sql`(${tasks.title} ilike ${like} or ${tasks.description} ilike ${like} or exists (select 1 from ${taskTags} tt join ${tags} tg on tg.id = tt.tag_id where tt.task_id = ${tasks.id} and tg.name ilike ${like}))`,
    );
  }
  if (q.ids) {
    const ids = q.ids.split(",").filter(Boolean);
    for (const id of ids) zUuid.parse(id);
    where.push(ids.length ? inArray(tasks.id, ids) : sql`false`);
  }
  const rows = await db
    .select({ task: tasks, planTitle: plans.title })
    .from(tasks)
    .innerJoin(plans, eq(plans.id, tasks.planId))
    .where(and(...where))
    .orderBy(...orderBy(q))
    .limit(1000);
  return { query: q, today, items: await decorate(db, rows, today) };
}

async function decorate(db: DbOrTx, rows: { task: TaskRow; planTitle: string }[], today: string): Promise<TaskDto[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.task.id);
  const tagRows = await db
    .select({ taskId: taskTags.taskId, name: tags.name })
    .from(taskTags)
    .innerJoin(tags, eq(tags.id, taskTags.tagId))
    .where(inArray(taskTags.taskId, ids))
    .orderBy(asc(tags.name));
  const logAgg = await db
    .select({
      taskId: executionLogs.taskId,
      actual: sql<number>`coalesce(sum(${executionLogs.actualMinutes}) filter (where ${executionLogs.endedAt} is not null), 0)::int`,
      logCount: sql<number>`count(*)::int`,
      blockerCount: sql<number>`count(*) filter (where ${executionLogs.blockerReason} is not null)::int`,
    })
    .from(executionLogs)
    .where(and(inArray(executionLogs.taskId, ids), isNull(executionLogs.deletedAt)))
    .groupBy(executionLogs.taskId);
  const tagMap = new Map<string, string[]>();
  for (const t of tagRows) tagMap.set(t.taskId, [...(tagMap.get(t.taskId) ?? []), t.name]);
  const aggMap = new Map(logAgg.map((a) => [a.taskId, a]));
  return rows.map(({ task, planTitle }) => {
    const a = aggMap.get(task.id);
    return {
      ...task,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
      deletedAt: task.deletedAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      planTitle,
      tags: tagMap.get(task.id) ?? [],
      actualMinutes: a?.actual ?? 0,
      logCount: a?.logCount ?? 0,
      blockerCount: a?.blockerCount ?? 0,
      isDelayed: isDelayed(task, today),
    };
  });
}

async function setTags(tx: Tx, taskId: string, names: string[]) {
  const unique = [...new Map(names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()].filter(Boolean);
  await tx.delete(taskTags).where(eq(taskTags.taskId, taskId));
  if (unique.length === 0) return;
  for (const name of unique) {
    await tx.execute(sql`insert into tags (name) values (${name}) on conflict ((lower(name))) do nothing`);
  }
  const rows = await tx
    .select({ id: tags.id })
    .from(tags)
    .where(inArray(sql`lower(${tags.name})`, unique.map((n) => n.toLowerCase())));
  await tx.insert(taskTags).values(rows.map((r) => ({ taskId, tagId: r.id })));
}

async function assertPlan(tx: DbOrTx, planId: string) {
  const [p] = await tx.select({ id: plans.id }).from(plans).where(eq(plans.id, planId));
  if (!p) throw notFound("계획");
}

export async function getTask(id: string, opts: { today?: string; db?: DbOrTx; includeDeleted?: boolean } = {}) {
  const db = opts.db ?? getDb();
  const today = opts.today ?? todayKst();
  const rows = await db
    .select({ task: tasks, planTitle: plans.title })
    .from(tasks)
    .innerJoin(plans, eq(plans.id, tasks.planId))
    .where(opts.includeDeleted ? eq(tasks.id, id) : and(eq(tasks.id, id), isNull(tasks.deletedAt)));
  if (rows.length === 0) throw notFound("할 일");
  const [dto] = await decorate(db, rows, today);
  const completions = await db
    .select()
    .from(taskCompletions)
    .where(eq(taskCompletions.taskId, id))
    .orderBy(asc(taskCompletions.cycle));
  return {
    task: dto,
    completions: completions.map((c) => ({
      ...c,
      completedAt: c.completedAt.toISOString(),
      revokedAt: c.revokedAt?.toISOString() ?? null,
    })),
  };
}

export async function createTask(raw: unknown) {
  const input = taskCreateSchema.parse(raw);
  const db = getDb();
  const id = await db.transaction(async (tx) => {
    await assertPlan(tx, input.planId);
    const [t] = await tx
      .insert(tasks)
      .values({
        planId: input.planId,
        title: input.title,
        description: input.description,
        dueDate: input.dueDate,
        priority: input.priority,
        estimatedMinutes: input.estimatedMinutes,
        status: input.status,
      })
      .returning({ id: tasks.id });
    await setTags(tx, t.id, input.tags);
    return t.id;
  });
  return (await getTask(id)).task;
}

export async function updateTask(id: string, raw: unknown) {
  const input = taskUpdateSchema.parse(raw);
  const db = getDb();
  await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(tasks).where(and(eq(tasks.id, id), isNull(tasks.deletedAt))).for("update");
    if (!cur) throw notFound("할 일");
    if (cur.version !== input.expectedVersion)
      throw conflict("STALE_VERSION", "다른 곳에서 할 일이 먼저 변경되었습니다. 새로고침 후 다시 시도하세요.", { version: cur.version });
    if (input.planId && input.planId !== cur.planId) await assertPlan(tx, input.planId);
    if (input.status && cur.status === "done")
      throw conflict("USE_UNCOMPLETE", "완료된 할 일은 '완료 취소'로만 상태를 되돌릴 수 있습니다.");
    await tx
      .update(tasks)
      .set({
        planId: input.planId ?? cur.planId,
        title: input.title ?? cur.title,
        description: input.description ?? cur.description,
        dueDate: input.dueDate !== undefined ? input.dueDate : cur.dueDate,
        priority: input.priority ?? cur.priority,
        estimatedMinutes: input.estimatedMinutes ?? cur.estimatedMinutes,
        status: input.status ?? cur.status,
        version: cur.version + 1,
        updatedAt: sql`now()`,
      })
      .where(eq(tasks.id, id));
    if (input.tags) await setTags(tx, id, input.tags);
  });
  return (await getTask(id)).task;
}

/** soft delete: deleted_at 기록. 집계·목록·검색에서 서버가 제외합니다. */
export async function deleteTask(id: string, expectedVersion?: number) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [cur] = await tx.select().from(tasks).where(and(eq(tasks.id, id), isNull(tasks.deletedAt))).for("update");
    if (!cur) throw notFound("할 일");
    if (expectedVersion !== undefined && cur.version !== expectedVersion)
      throw conflict("STALE_VERSION", "다른 곳에서 할 일이 먼저 변경되었습니다.", { version: cur.version });
    const [t] = await tx
      .update(tasks)
      .set({ deletedAt: sql`now()`, version: cur.version + 1, updatedAt: sql`now()` })
      .where(eq(tasks.id, id))
      .returning({ id: tasks.id, deletedAt: tasks.deletedAt });
    return { id: t.id, deletedAt: t.deletedAt!.toISOString() };
  });
}

export async function listTags() {
  const db = getDb();
  const rows = await db
    .select({ name: tags.name, count: sql<number>`count(${tasks.id})::int` })
    .from(tags)
    .leftJoin(taskTags, eq(taskTags.tagId, tags.id))
    .leftJoin(tasks, and(eq(tasks.id, taskTags.taskId), isNull(tasks.deletedAt)))
    .groupBy(tags.id, tags.name)
    .orderBy(asc(tags.name));
  return rows.filter((r) => r.count > 0);
}
