// CARD 2 (C09~C20): 할 일 CRUD·완료·완료 취소·삭제·마감일·우선순위·태그·예상 시간·검색·필터·정렬
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as plansRoute from "@/app/api/plans/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as taskRoute from "@/app/api/tasks/[id]/route";
import * as completeRoute from "@/app/api/tasks/[id]/complete/route";
import * as uncompleteRoute from "@/app/api/tasks/[id]/uncomplete/route";
import { listTasks } from "@/server/tasks";
import { call, setActor } from "../support/api";
import { signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

let planId: string;
let plan2: string;
const mk = async (over: Record<string, unknown> = {}) => {
  const r = await call(tasksRoute.POST, {
    body: { planId, title: "할 일", priority: "medium", estimatedMinutes: 30, dueDate: "2026-12-10", ...over },
  });
  if (r.status !== 201) throw new Error(JSON.stringify(r.json));
  return r.json;
};

let me: TestUser;
beforeEach(async () => {
  await truncateAll();
  me = await signUp("me");
  setActor(me);
  planId = (await call(plansRoute.POST, { body: basePlan })).json.id;
  plan2 = (await call(plansRoute.POST, { body: { ...basePlan, title: "두 번째 계획" } })).json.id;
});

describe("tasks CRUD", () => {
  it("C09·C14~C17: 생성 시 계획 ID·마감일·우선순위·태그·예상 시간을 저장한다", async () => {
    const t = await mk({ title: "보고서 초안", tags: ["글쓰기", "과제"], priority: "high", estimatedMinutes: 90 });
    expect(t).toMatchObject({ planId, title: "보고서 초안", dueDate: "2026-12-10", priority: "high", estimatedMinutes: 90, status: "todo" });
    expect(t.tags.sort()).toEqual(["과제", "글쓰기"]);
    const { rows } = await getPool().query("select due_date, priority, estimated_minutes from tasks where id = $1", [t.id]);
    expect(rows[0]).toEqual({ due_date: "2026-12-10", priority: "high", estimated_minutes: 90 });
  });

  it("존재하지 않는 계획에는 할 일을 만들 수 없다", async () => {
    const r = await call(tasksRoute.POST, {
      body: { planId: "00000000-0000-4000-8000-000000000000", title: "x", priority: "low", estimatedMinutes: 1 },
    });
    expect(r.status).toBe(404);
    expect(await count("tasks")).toBe(0);
  });

  it("C10: 수정은 version 으로 보호되고, 생략한 필드(태그 등)는 유지된다", async () => {
    const t = await mk({ tags: ["a"] });
    const u = await call(taskRoute.PATCH, { method: "PATCH", params: { id: t.id }, body: { expectedVersion: 1, title: "새 제목", dueDate: null } });
    expect(u.status).toBe(200);
    expect(u.json).toMatchObject({ title: "새 제목", dueDate: null, version: 2, tags: ["a"] });
    const stale = await call(taskRoute.PATCH, { method: "PATCH", params: { id: t.id }, body: { expectedVersion: 1, title: "x" } });
    expect(stale.status).toBe(409);
  });

  it("C11·C12: 완료 후 완료 취소하면 진행 중으로 돌아간다", async () => {
    const t = await mk();
    const c = await call(completeRoute.POST, { params: { id: t.id }, headers: { "idempotency-key": "key-complete-1" }, body: { expectedCycle: 0 } });
    expect(c.status).toBe(201);
    expect(c.json.task.status).toBe("done");
    const u = await call(uncompleteRoute.POST, { params: { id: t.id }, headers: { "idempotency-key": "key-undo-1" }, body: { expectedCycle: 1 } });
    expect(u.status).toBe(200);
    expect(u.json.task.status).toBe("in_progress");
    expect(await count("task_completions", "revoked_at is null")).toBe(0);
    expect(await count("task_completions")).toBe(1);
  });

  it("C13: 삭제는 soft delete 이며 서버 목록·조회에서 제외된다", async () => {
    const t = await mk();
    const d = await call(taskRoute.DELETE, { method: "DELETE", params: { id: t.id } });
    expect(d.status).toBe(200);
    expect(await count("tasks", "deleted_at is not null")).toBe(1);
    expect((await call(taskRoute.GET, { params: { id: t.id } })).status).toBe(404);
    expect((await listTasks(me.id, {})).items).toHaveLength(0);
    expect((await call(taskRoute.DELETE, { method: "DELETE", params: { id: t.id } })).status).toBe(404);
  });
});

describe("search / filter / sort", () => {
  beforeEach(async () => {
    await mk({ title: "알고리즘 문제 풀이", description: "DP 복습", tags: ["코딩"], priority: "high", estimatedMinutes: 60, dueDate: "2026-12-05" });
    await mk({ title: "영어 단어", description: "토익 대비", tags: ["어학"], priority: "low", estimatedMinutes: 20, dueDate: "2026-12-20" });
    await mk({ title: "회의록 정리", description: "팀 프로젝트 50% 진행", tags: ["팀", "코딩"], priority: "medium", estimatedMinutes: 60, dueDate: null });
    await mk({ planId: plan2, title: "운동", priority: "medium", estimatedMinutes: 45, dueDate: "2026-12-09" });
  });

  it("C18: 제목·설명·태그로 검색하고 LIKE 특수문자를 문자 그대로 취급한다", async () => {
    expect((await listTasks(me.id, { q: "알고리즘" })).items.map((t) => t.title)).toEqual(["알고리즘 문제 풀이"]);
    expect((await listTasks(me.id, { q: "토익" })).items.map((t) => t.title)).toEqual(["영어 단어"]);
    expect((await listTasks(me.id, { q: "코딩" })).items).toHaveLength(2);
    expect((await listTasks(me.id, { q: "50%" })).items.map((t) => t.title)).toEqual(["회의록 정리"]);
    expect((await listTasks(me.id, { q: "%" })).items).toHaveLength(1);
  });

  it("C19: 계획·상태·우선순위·태그·마감일·지연 여부로 필터링한다", async () => {
    expect((await listTasks(me.id, { planId: plan2 })).items.map((t) => t.title)).toEqual(["운동"]);
    expect((await listTasks(me.id, { priority: "high" })).items).toHaveLength(1);
    expect((await listTasks(me.id, { tag: "팀" })).items.map((t) => t.title)).toEqual(["회의록 정리"]);
    expect((await listTasks(me.id, { status: "todo" })).items).toHaveLength(4);
    expect((await listTasks(me.id, { dueFrom: "2026-12-06", dueTo: "2026-12-31" })).items.map((t) => t.title)).toEqual(["운동", "영어 단어"]);
    const overdue = await listTasks(me.id, { overdue: "true" }, { today: "2026-12-09" });
    expect(overdue.items.map((t) => t.title)).toEqual(["알고리즘 문제 풀이"]); // 12-09 마감(오늘)은 지연 아님
    expect((await listTasks(me.id, { overdue: "false" }, { today: "2026-12-09" })).items).toHaveLength(3);
  });

  it("C20: 화면에 표시한 기준대로 정렬하고 동점은 생성 순서·ID 로 안정적이다", async () => {
    const byEst = await listTasks(me.id, { sort: "estimatedMinutes", order: "desc" });
    expect(byEst.items.map((t) => t.estimatedMinutes)).toEqual([60, 60, 45, 20]);
    expect(byEst.items.slice(0, 2).map((t) => t.title)).toEqual(["알고리즘 문제 풀이", "회의록 정리"]);
    const again = await listTasks(me.id, { sort: "estimatedMinutes", order: "desc" });
    expect(again.items.map((t) => t.id)).toEqual(byEst.items.map((t) => t.id));
    const due = await listTasks(me.id, { sort: "dueDate", order: "asc" });
    expect(due.items.map((t) => t.dueDate)).toEqual(["2026-12-05", "2026-12-09", "2026-12-20", null]);
    const dueDesc = await listTasks(me.id, { sort: "dueDate", order: "desc" });
    expect(dueDesc.items.map((t) => t.dueDate)).toEqual(["2026-12-20", "2026-12-09", "2026-12-05", null]);
    const pr = await listTasks(me.id, { sort: "priority", order: "desc" });
    expect(pr.items.map((t) => t.priority)).toEqual(["high", "medium", "medium", "low"]);
    const title = await listTasks(me.id, { sort: "title", order: "asc" });
    expect(title.items.map((t) => t.title)).toEqual([...title.items.map((t) => t.title)].sort());
    const created = await listTasks(me.id, { sort: "createdAt", order: "desc" });
    expect(created.items[0].title).toBe("운동");
  });

  it("허용되지 않은 정렬 키·필터 값은 400", async () => {
    expect((await call(tasksRoute.GET, { path: "/api/tasks?sort=evil;drop" })).status).toBe(400);
    expect((await call(tasksRoute.GET, { path: "/api/tasks?status=deleted" })).status).toBe(400);
  });
});
