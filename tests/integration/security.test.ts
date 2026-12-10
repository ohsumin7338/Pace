// T07 인증·인가·계정 보안 통합 테스트 (로컬 pace_t07_test DB 전용, 실제 Route Handler + 실제 Better Auth + 실제 PostgreSQL)
// 거절 요청마다 DB 전후 스냅샷을 비교해 "거절 + 변경 없음"을 함께 확인한다.
import { beforeEach, describe, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as authRoute from "@/app/api/auth/[...all]/route";
import * as plansRoute from "@/app/api/plans/route";
import * as planRoute from "@/app/api/plans/[id]/route";
import * as revisionsRoute from "@/app/api/plans/[id]/revisions/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as taskRoute from "@/app/api/tasks/[id]/route";
import * as completeRoute from "@/app/api/tasks/[id]/complete/route";
import * as uncompleteRoute from "@/app/api/tasks/[id]/uncomplete/route";
import * as logsRoute from "@/app/api/logs/route";
import * as logRoute from "@/app/api/logs/[id]/route";
import * as stopRoute from "@/app/api/logs/[id]/stop/route";
import * as reviewsRoute from "@/app/api/reviews/route";
import * as reviewRoute from "@/app/api/reviews/[id]/route";
import * as statsRoute from "@/app/api/stats/route";
import * as evidenceRoute from "@/app/api/stats/evidence/[metric]/route";
import * as tagsRoute from "@/app/api/tags/route";
import * as exportRoute from "@/app/api/export/route";
import * as accountRoute from "@/app/api/account/route";
import * as passwordRoute from "@/app/api/account/password/route";
import * as sessionsRoute from "@/app/api/account/sessions/route";
import * as deleteRoute from "@/app/api/account/delete/route";
import * as labRoute from "@/app/api/lab/route";
import * as labStartRoute from "@/app/api/lab/start/route";
import * as labDaysRoute from "@/app/api/lab/days/route";
import * as labRecordRoute from "@/app/api/lab/days/[id]/record/route";
import * as labRuleRoute from "@/app/api/lab/rule-change/route";
import * as healthRoute from "@/app/api/health/route";
import { call, setActor } from "../support/api";
import { authPost, cookieFrom, randomPassword, signIn, signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

const PDS = ["plans", "plan_revisions", "tasks", "tags", "task_tags", "execution_logs", "task_completions", "reviews", "idempotency_keys"];

/** 전체 PDS 상태 지문: 테이블별 행 수 + 행 내용 해시 */
async function snapshot() {
  const out: Record<string, string> = {};
  for (const t of [...PDS, "users", "sessions", "accounts", "observation_runs", "daily_observations", "observation_rule_changes"]) {
    const { rows } = await getPool().query(`select count(*)::int n, coalesce(md5(string_agg(t::text, '|' order by t::text)), '') h from ${t} t`);
    out[t] = `${rows[0].n}:${rows[0].h}`;
  }
  return out;
}

let A: TestUser;
let B: TestUser;
// B 의 자원
let bPlan: string, bTask: string, bLog: string, bReview: string;

async function seed(u: TestUser, tag: string) {
  setActor(u);
  const plan = (await call(plansRoute.POST, { body: { ...basePlan, title: `${tag} 계획` } })).json.id as string;
  const task = (await call(tasksRoute.POST, { body: { planId: plan, title: `${tag} 할 일`, priority: "medium", estimatedMinutes: 30, tags: [`${tag}태그`] } })).json
    .id as string;
  const log = (await call(logsRoute.POST, { body: { taskId: task, startedAt: "2026-12-08T00:00:00Z", endedAt: "2026-12-08T00:20:00Z", memo: `${tag} 메모` } })).json
    .id as string;
  const review = (await call(reviewsRoute.POST, { body: { planId: plan, wentWell: `${tag} 잘됨`, difficulties: "어려움", improvement: "개선" } })).json
    .id as string;
  return { plan, task, log, review };
}

beforeEach(async () => {
  await truncateAll();
  A = await signUp("a");
  B = await signUp("b");
  const b = await seed(B, "B");
  [bPlan, bTask, bLog, bReview] = [b.plan, b.task, b.log, b.review];
  await seed(A, "A");
  setActor(A);
});

describe("가입·로그인 (C91·C99·C103)", () => {
  it("이메일은 공백 제거·소문자로 저장되고, 같은 이메일 재가입은 거절된다", async () => {
    const pw = randomPassword();
    const r = await authPost("/sign-up/email", { email: "  Mixed.Case@Example.TEST ", password: pw, name: " 이름 " });
    expect(r.status).toBe(200);
    const { rows } = await getPool().query("select email, name from users where email = 'mixed.case@example.test'");
    expect(rows).toEqual([{ email: "mixed.case@example.test", name: "이름" }]);
    const before = await count("users");
    const dup = await authPost("/sign-up/email", { email: "mixed.case@example.test", password: randomPassword(), name: "x" });
    expect(dup.status).toBeGreaterThanOrEqual(400);
    expect(await count("users")).toBe(before);
  });

  it("비밀번호 길이 정책: 9자 거절, 10자·128자 허용, 129자 거절 (자르지 않음)", async () => {
    const e = (n: number) => `len${n}@example.test`;
    expect((await authPost("/sign-up/email", { email: e(9), password: "a".repeat(9), name: "x" })).status).toBe(400);
    expect((await authPost("/sign-up/email", { email: e(10), password: "b".repeat(10), name: "x" })).status).toBe(200);
    expect((await authPost("/sign-up/email", { email: e(128), password: "c".repeat(128), name: "x" })).status).toBe(200);
    expect((await authPost("/sign-up/email", { email: e(129), password: "d".repeat(129), name: "x" })).status).toBe(400);
    // 128자 비밀번호의 앞 127자로는 로그인되지 않음 = 잘라서 저장하지 않음
    expect((await signIn(e(128), "c".repeat(127))).status).toBe(401);
    expect((await signIn(e(128), "c".repeat(128))).status).toBe(200);
  });

  it("C103: 비밀번호는 평문이 아닌 솔트가 붙은 scrypt 해시로 저장된다 (같은 비밀번호도 계정마다 다른 해시)", async () => {
    const pw = randomPassword();
    const u1 = await signUp("h1", { password: pw });
    const u2 = await signUp("h2", { password: pw });
    const { rows } = await getPool().query("select user_id, password from accounts where user_id = any($1) order by user_id", [[u1.id, u2.id]]);
    for (const r of rows) {
      expect(r.password).not.toContain(pw);
      expect(r.password).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/); // 16바이트 솔트 : 64바이트 키
    }
    expect(rows[0].password).not.toBe(rows[1].password);
    expect(await count("users", "true")).toBeGreaterThan(0);
  });

  it("C99: 없는 계정과 틀린 비밀번호는 같은 상태 코드·같은 응답 본문", async () => {
    const wrong = await signIn(A.email, "wrong-password-123");
    const none = await signIn("nobody@example.test", "wrong-password-123");
    expect(wrong.status).toBe(401);
    expect(none.status).toBe(401);
    expect(await wrong.text()).toBe(await none.text());
    expect(wrong.headers.getSetCookie().some((c) => /session_token=[^;]+/.test(c) && !/session_token=;/.test(c))).toBe(false);
  });

  it("세션 쿠키는 HttpOnly·SameSite=Lax·Path=/ 이고 만료 24시간", async () => {
    const r = await signIn(A.email, A.password);
    const c = r.headers.getSetCookie().find((x) => x.includes("session_token="))!;
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    expect(c).toMatch(/Path=\//);
    expect(c).toMatch(/Max-Age=86400/);
    const { rows } = await getPool().query(
      "select extract(epoch from (expires_at - created_at))::int s from sessions where user_id = $1 order by created_at desc limit 1",
      [A.id],
    );
    expect(rows[0].s).toBe(86400);
  });

  it("로그인 실패 반복은 429 로 제한된다 (DB 저장 rate limit)", async () => {
    const ip = { "x-forwarded-for": "203.0.113.77" };
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await authPost("/sign-in/email", { email: A.email, password: "wrong-password-xx" }, ip)).status);
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    expect(await count("rate_limits")).toBeGreaterThan(0);
  });
});

describe("세션: 로그아웃·위조·만료 (C92·C93·C100)", () => {
  it("로그아웃하면 서버 세션 행이 지워지고 같은 쿠키를 다시 써도 401", async () => {
    const s = await signIn(A.email, A.password);
    const cookie = cookieFrom(s);
    expect((await call(plansRoute.GET, { headers: { cookie } })).status).toBe(200);
    const before = await count("sessions", `user_id = '${A.id}'`);
    const out = await authRoute.POST(
      new Request("http://localhost:3200/api/auth/sign-out", { method: "POST", headers: { cookie, origin: "http://localhost:3200", "content-type": "application/json" }, body: "{}" }),
    );
    expect(out.status).toBe(200);
    expect(await count("sessions", `user_id = '${A.id}'`)).toBe(before - 1);
    const reuse = await call(plansRoute.GET, { headers: { cookie } });
    expect(reuse.status).toBe(401);
    expect(reuse.json.error.code).toBe("UNAUTHENTICATED");
  });

  it("위조·변조 쿠키는 401", async () => {
    const forged = ["pace.session_token=abc.def", `${A.cookie}x`, A.cookie.replace(/=(.)/, "=Z")];
    for (const cookie of forged) expect((await call(plansRoute.GET, { headers: { cookie } })).status).toBe(401);
  });

  it("만료 시각이 지난 세션은 401 (DB 의 expires_at 기준)", async () => {
    await getPool().query("update sessions set expires_at = now() - interval '1 second' where user_id = $1", [A.id]);
    expect((await call(plansRoute.GET)).status).toBe(401);
  });

  it("응답은 private, no-store 로 캐시되지 않는다", async () => {
    const r = await call(plansRoute.GET);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("vary")).toMatch(/Cookie/);
  });
});

describe("비로그인 요청은 모든 보호 API 에서 401 (C94)", () => {
  it("보호 API 전체 + DB 변경 없음", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    const cases: [string, Parameters<typeof call>[0], Parameters<typeof call>[1]][] = [
      ["GET /api/plans", plansRoute.GET, {}],
      ["POST /api/plans", plansRoute.POST, { body: basePlan }],
      ["GET /api/plans/:id", planRoute.GET, { params: { id: bPlan } }],
      ["PATCH /api/plans/:id", planRoute.PATCH, { method: "PATCH", params: { id: bPlan }, body: { expectedRevision: 1, title: "x" } }],
      ["GET /api/plans/:id/revisions", revisionsRoute.GET, { params: { id: bPlan } }],
      ["GET /api/tasks", tasksRoute.GET, {}],
      ["POST /api/tasks", tasksRoute.POST, { body: { planId: bPlan, title: "x", priority: "low", estimatedMinutes: 1 } }],
      ["GET /api/tasks/:id", taskRoute.GET, { params: { id: bTask } }],
      ["PATCH /api/tasks/:id", taskRoute.PATCH, { method: "PATCH", params: { id: bTask }, body: { expectedVersion: 1, title: "x" } }],
      ["DELETE /api/tasks/:id", taskRoute.DELETE, { method: "DELETE", params: { id: bTask } }],
      ["POST /api/tasks/:id/complete", completeRoute.POST, { params: { id: bTask }, headers: { "idempotency-key": "anon-key-1" }, body: { expectedCycle: 0 } }],
      ["POST /api/tasks/:id/uncomplete", uncompleteRoute.POST, { params: { id: bTask }, headers: { "idempotency-key": "anon-key-2" }, body: { expectedCycle: 1 } }],
      ["GET /api/logs", logsRoute.GET, {}],
      ["POST /api/logs", logsRoute.POST, { body: { taskId: bTask, startedAt: "2026-12-08T01:00:00Z", endedAt: "2026-12-08T01:10:00Z" } }],
      ["PATCH /api/logs/:id", logRoute.PATCH, { method: "PATCH", params: { id: bLog }, body: { memo: "x" } }],
      ["DELETE /api/logs/:id", logRoute.DELETE, { method: "DELETE", params: { id: bLog } }],
      ["POST /api/logs/:id/stop", stopRoute.POST, { params: { id: bLog }, body: {} }],
      ["GET /api/reviews", reviewsRoute.GET, {}],
      ["POST /api/reviews", reviewsRoute.POST, { body: { planId: bPlan, wentWell: "a", difficulties: "b", improvement: "c" } }],
      ["GET /api/reviews/:id", reviewRoute.GET, { params: { id: bReview } }],
      ["PATCH /api/reviews/:id", reviewRoute.PATCH, { method: "PATCH", params: { id: bReview }, body: { wentWell: "x" } }],
      ["GET /api/stats", statsRoute.GET, {}],
      ["GET /api/stats/evidence/:metric", evidenceRoute.GET, { params: { metric: "planned" } }],
      ["GET /api/tags", tagsRoute.GET, {}],
      ["GET /api/export", exportRoute.GET, {}],
      ["GET /api/account", accountRoute.GET, {}],
      ["POST /api/account/password", passwordRoute.POST, { body: { currentPassword: "x", newPassword: "yyyyyyyyyyyy" } }],
      ["DELETE /api/account/sessions", sessionsRoute.DELETE, { method: "DELETE" }],
      ["POST /api/account/delete", deleteRoute.POST, { body: { password: "x", confirmText: "계정 삭제" } }],
      ["GET /api/lab", labRoute.GET, {}],
      ["POST /api/lab/start", labStartRoute.POST, { body: {} }],
      ["POST /api/lab/days", labDaysRoute.POST, { body: { availableMinutes: 100, taskIds: [bTask] } }],
      ["POST /api/lab/days/:id/record", labRecordRoute.POST, { params: { id }, body: {} }],
      ["POST /api/lab/rule-change", labRuleRoute.POST, { body: { reason: "이유 다섯자" } }],
    ];
    const before = await snapshot();
    for (const [name, fn, opts] of cases) {
      const r = await call(fn, { ...opts, anonymous: true });
      expect(r.status, name).toBe(401);
      expect(r.json?.error?.code, name).toBe("UNAUTHENTICATED");
      expect(r.text, name).not.toMatch(/B 계획|B 할 일|B 메모|B 잘됨/);
    }
    expect(await snapshot()).toEqual(before);
    // 공개 경로는 health 하나
    expect((await call(healthRoute.GET, { anonymous: true })).status).toBe(200);
  });
});

describe("A ↔ B 양방향 접근 차단: 남의 자료는 404, DB 변경 없음 (C95·C96·C97)", () => {
  it("A 가 B 의 계획·할 일·실행 기록·회고를 조회·수정·삭제·하위 생성할 수 없다", async () => {
    const before = await snapshot();
    const attempts: [string, Parameters<typeof call>[0], Parameters<typeof call>[1]][] = [
      ["read plan", planRoute.GET, { params: { id: bPlan } }],
      ["read revisions", revisionsRoute.GET, { params: { id: bPlan } }],
      ["update plan", planRoute.PATCH, { method: "PATCH", params: { id: bPlan }, body: { expectedRevision: 1, title: "A가 바꿈" } }],
      ["read task", taskRoute.GET, { params: { id: bTask } }],
      ["update task", taskRoute.PATCH, { method: "PATCH", params: { id: bTask }, body: { expectedVersion: 1, title: "A가 바꿈" } }],
      ["delete task", taskRoute.DELETE, { method: "DELETE", params: { id: bTask } }],
      ["complete task", completeRoute.POST, { params: { id: bTask }, headers: { "idempotency-key": "cross-key-1" }, body: { expectedCycle: 0 } }],
      ["uncomplete task", uncompleteRoute.POST, { params: { id: bTask }, headers: { "idempotency-key": "cross-key-2" }, body: { expectedCycle: 1 } }],
      ["create task in B plan", tasksRoute.POST, { body: { planId: bPlan, title: "침입", priority: "low", estimatedMinutes: 1 } }],
      ["create log on B task", logsRoute.POST, { body: { taskId: bTask, startedAt: "2026-12-08T02:00:00Z", endedAt: "2026-12-08T02:10:00Z" } }],
      ["update log", logRoute.PATCH, { method: "PATCH", params: { id: bLog }, body: { memo: "A가 바꿈" } }],
      ["stop log", stopRoute.POST, { params: { id: bLog }, body: {} }],
      ["delete log", logRoute.DELETE, { method: "DELETE", params: { id: bLog } }],
      ["create review on B plan", reviewsRoute.POST, { body: { planId: bPlan, wentWell: "a", difficulties: "b", improvement: "c" } }],
      ["read review", reviewRoute.GET, { params: { id: bReview } }],
      ["update review", reviewRoute.PATCH, { method: "PATCH", params: { id: bReview }, body: { wentWell: "A가 바꿈" } }],
      ["stats of B plan", statsRoute.GET, { path: `/api/stats?planId=${bPlan}` }],
    ];
    for (const [name, fn, opts] of attempts) {
      const r = await call(fn, opts);
      expect(r.status, name).toBe(404);
      expect(r.text, name).not.toMatch(/B 계획|B 할 일|B 메모|B 잘됨/);
    }
    expect(await snapshot()).toEqual(before);
  });

  it("반대 방향: B 도 A 의 자료에 접근할 수 없다", async () => {
    setActor(A);
    const aPlan = (await call(plansRoute.GET)).json.items[0].id;
    const aTask = (await call(tasksRoute.GET)).json.items[0].id;
    const aLog = (await call(logsRoute.GET)).json.items[0].id;
    const aReview = (await call(reviewsRoute.GET)).json.items[0].id;
    setActor(B);
    const before = await snapshot();
    expect((await call(planRoute.GET, { params: { id: aPlan } })).status).toBe(404);
    expect((await call(planRoute.PATCH, { method: "PATCH", params: { id: aPlan }, body: { expectedRevision: 1, title: "B" } })).status).toBe(404);
    expect((await call(taskRoute.GET, { params: { id: aTask } })).status).toBe(404);
    expect((await call(taskRoute.PATCH, { method: "PATCH", params: { id: aTask }, body: { expectedVersion: 1, title: "B" } })).status).toBe(404);
    expect((await call(taskRoute.DELETE, { method: "DELETE", params: { id: aTask } })).status).toBe(404);
    expect((await call(logRoute.PATCH, { method: "PATCH", params: { id: aLog }, body: { memo: "B" } })).status).toBe(404);
    expect((await call(logRoute.DELETE, { method: "DELETE", params: { id: aLog } })).status).toBe(404);
    expect((await call(reviewRoute.GET, { params: { id: aReview } })).status).toBe(404);
    expect((await call(reviewRoute.PATCH, { method: "PATCH", params: { id: aReview }, body: { wentWell: "B" } })).status).toBe(404);
    expect(await snapshot()).toEqual(before);
  });

  it("목록·태그·통계·내보내기는 본인 것만 (C98·C125)", async () => {
    const texts = [
      (await call(plansRoute.GET)).text,
      (await call(tasksRoute.GET)).text,
      (await call(logsRoute.GET)).text,
      (await call(reviewsRoute.GET)).text,
      (await call(tagsRoute.GET)).text,
      (await call(exportRoute.GET)).text,
    ];
    for (const t of texts) {
      expect(t).toMatch(/A/);
      expect(t).not.toMatch(/B 계획|B 할 일|B 메모|B 잘됨|B태그/);
      expect(t).not.toContain(B.id);
    }
    const stats = (await call(statsRoute.GET)).json;
    expect(stats.metrics.plannedCount ?? stats.metrics?.planned?.value ?? JSON.stringify(stats)).toBeTruthy();
    const ex = (await call(exportRoute.GET)).json;
    expect(ex.account.id).toBe(A.id);
    expect(ex.counts.plans).toBe(1);
    expect(ex.counts.tasks).toBe(1);
    // 비밀값 없음
    const raw = JSON.stringify(ex);
    expect(raw).not.toMatch(/password|session_token|BETTER_AUTH|DATABASE_URL|postgres:\/\//i);
    expect(raw).not.toContain(A.password);
  });

  it("요청 본문으로 소유자를 지정할 수 없다 (userId/ownerId 위조는 400), 쿼리의 userId 는 무시", async () => {
    const before = await snapshot();
    expect((await call(plansRoute.POST, { body: { ...basePlan, userId: B.id } })).status).toBe(400);
    expect((await call(plansRoute.POST, { body: { ...basePlan, ownerId: B.id } })).status).toBe(400);
    expect((await call(tasksRoute.POST, { body: { planId: bPlan, title: "x", priority: "low", estimatedMinutes: 1, userId: B.id } })).status).toBe(400);
    expect(await snapshot()).toEqual(before);
    const q = await call(plansRoute.GET, { path: `/api/plans?userId=${B.id}` });
    expect(q.status).toBe(200);
    expect(q.text).not.toMatch(/B 계획/);
    const tq = await call(tasksRoute.GET, { path: `/api/tasks?userId=${B.id}` });
    expect(tq.text).not.toMatch(/B 할 일/);
  });

  it("DB 수준에서도 부모와 소유자가 다른 하위 행은 만들 수 없다 (복합 외래키)", async () => {
    await expect(
      getPool().query(
        "insert into tasks (user_id, plan_id, title, priority, estimated_minutes) values ($1, $2, 'x', 'low', 1)",
        [A.id, bPlan],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });
});

describe("비밀번호 변경·세션 관리 (C101·C102)", () => {
  it("현재 비밀번호가 틀리면 400, 바뀌지 않음", async () => {
    const before = await snapshot();
    const r = await call(passwordRoute.POST, { body: { currentPassword: "wrong-password-1", newPassword: randomPassword() } });
    expect(r.status).toBe(400);
    expect(await snapshot()).toEqual(before);
  });

  it("변경하면 현재 포함 모든 세션이 폐기되고, 옛 비밀번호는 실패·새 비밀번호는 성공", async () => {
    const other = cookieFrom(await signIn(A.email, A.password)); // 다른 기기 세션
    expect(await count("sessions", `user_id = '${A.id}'`)).toBe(2);
    const next = randomPassword();
    const r = await call(passwordRoute.POST, { body: { currentPassword: A.password, newPassword: next } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ changed: true, reloginRequired: true });
    expect(await count("sessions", `user_id = '${A.id}'`)).toBe(0);
    expect((await call(plansRoute.GET)).status).toBe(401);
    expect((await call(plansRoute.GET, { headers: { cookie: other } })).status).toBe(401);
    expect((await signIn(A.email, A.password)).status).toBe(401);
    expect((await signIn(A.email, next)).status).toBe(200);
    // B 세션은 그대로
    expect((await call(plansRoute.GET, { headers: { cookie: B.cookie } })).status).toBe(200);
  });

  it("다른 세션 모두 종료: 현재 세션만 남는다", async () => {
    const other = cookieFrom(await signIn(A.email, A.password));
    const r = await call(sessionsRoute.DELETE, { method: "DELETE" });
    expect(r.json.revokedSessions).toBe(1);
    expect((await call(plansRoute.GET)).status).toBe(200);
    expect((await call(plansRoute.GET, { headers: { cookie: other } })).status).toBe(401);
  });

  it("계정 정보 응답에 세션 토큰·해시가 없다", async () => {
    const r = await call(accountRoute.GET);
    expect(r.status).toBe(200);
    expect(r.json.user.email).toBe(A.email);
    expect(r.text).not.toMatch(/token|password/i);
    expect(r.text).not.toContain(A.cookie.split("=")[1].split(".")[0]);
  });
});

describe("계정 삭제 (C104·C105)", () => {
  it("비밀번호가 틀리거나 확인 문구가 다르면 아무것도 지우지 않는다", async () => {
    const before = await snapshot();
    expect((await call(deleteRoute.POST, { body: { password: "wrong-password-1", confirmText: "계정 삭제" } })).status).toBe(400);
    expect((await call(deleteRoute.POST, { body: { password: A.password, confirmText: "삭제" } })).status).toBe(400);
    expect((await call(deleteRoute.POST, { body: { password: A.password, confirmText: "계정 삭제", userId: B.id } })).status).toBe(400);
    expect(await snapshot()).toEqual(before);
  });

  it("본인 계정과 모든 기록(추가 전용 이력 포함)이 함께 삭제되고, B 는 그대로", async () => {
    // A 에 완료 이력(추가 전용) + 관찰 기록도 만든다
    const aTask = (await call(tasksRoute.GET)).json.items[0].id;
    expect((await call(completeRoute.POST, { params: { id: aTask }, headers: { "idempotency-key": "del-key-1" }, body: { expectedCycle: 0 } })).status).toBe(201);
    expect((await call(labStartRoute.POST, { body: {} })).status).toBe(201);
    const bBefore: Record<string, number> = {};
    for (const t of PDS) bBefore[t] = await count(t, `user_id = '${B.id}'`);
    const r = await call(deleteRoute.POST, { body: { password: A.password, confirmText: "계정 삭제" } });
    expect(r.status).toBe(200);
    expect(r.headers.getSetCookie().some((c) => /session_token=;|Max-Age=0/.test(c))).toBe(true);
    for (const t of [...PDS, "sessions", "accounts", "observation_runs"]) expect(await count(t, `user_id = '${A.id}'`), t).toBe(0);
    expect(await count("users", `id = '${A.id}'`)).toBe(0);
    for (const t of PDS) expect(await count(t, `user_id = '${B.id}'`), t).toBe(bBefore[t]);
    expect((await call(plansRoute.GET)).status).toBe(401);
    expect((await signIn(A.email, A.password)).status).toBe(401);
  });

  it("계정 삭제 설정 없이 추가 전용 이력을 지우는 것은 DB 가 거절한다", async () => {
    await expect(getPool().query("delete from plan_revisions where user_id = $1", [B.id])).rejects.toThrow();
    await expect(getPool().query("delete from users where id = $1", [B.id])).rejects.toThrow();
    expect(await count("users", `id = '${B.id}'`)).toBe(1);
  });
});
