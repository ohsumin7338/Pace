// 보안 확인 증거 기록기 (로컬 테스트 DB, 일회성 테스트 계정).
// 실제 요청을 보내고 받은 상태 코드·응답 본문·DB 건수를 그대로 docs/evidence/t07-test-env/security-http-evidence.md 에 쓴다.
// 쿠키·토큰은 앞 6자만 남기고 가리며, 비밀번호는 실행마다 무작위로 만들고 기록하지 않는다.
// 이 파일의 값은 테스트 환경 결과이며 운영 배포 증거가 아니다.
import fs from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getPool } from "@/db/client";
import * as authRoute from "@/app/api/auth/[...all]/route";
import * as plansRoute from "@/app/api/plans/route";
import * as planRoute from "@/app/api/plans/[id]/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as taskRoute from "@/app/api/tasks/[id]/route";
import * as passwordRoute from "@/app/api/account/password/route";
import { call, setActor } from "../support/api";
import { authPost, cookieFrom, randomPassword, signIn, signUp, type TestUser } from "../support/auth";
import { basePlan, count, truncateAll } from "../support/db";

const OUT = "docs/evidence/t07-test-env/security-http-evidence.md";
const lines: string[] = [];
const mask = (s: string) => s.replace(/(session_token=)([^;\s"]{6})[^;\s"]*/g, "$1$2…(가림)");
const body = (t: string) => (t.length > 600 ? `${t.slice(0, 600)}…(생략)` : t);
let A: TestUser, B: TestUser;
let aPlan: string, bPlan: string, bTask: string;

async function rec(title: string, req: string, fn: () => Promise<{ status: number; text: string }>, counts?: () => Promise<string>) {
  const before = counts ? await counts() : "";
  const r = await fn();
  const after = counts ? await counts() : "";
  lines.push(`#### ${title}`, "", "```http", mask(req), "```", "", "```text", `HTTP ${r.status}`, mask(body(r.text)), "```");
  if (counts) lines.push("", `DB 전: ${before}  /  DB 후: ${after}  →  ${before === after ? "변경 없음" : "변경됨"}`);
  lines.push("");
  return { ...r, before, after };
}

const bCounts = async () =>
  `B plans=${await count("plans", `user_id='${B.id}'`)}, B tasks(삭제 안 됨)=${await count("tasks", `user_id='${B.id}' and deleted_at is null`)}, B plan 제목='${(await getPool().query("select title from plans where id=$1", [bPlan])).rows[0]?.title}'`;

beforeAll(async () => {
  await truncateAll();
  A = await signUp("evidence-a");
  B = await signUp("evidence-b");
  setActor(B);
  bPlan = (await call(plansRoute.POST, { body: { ...basePlan, title: "B의 계획" } })).json.id;
  bTask = (await call(tasksRoute.POST, { body: { planId: bPlan, title: "B의 할 일", priority: "low", estimatedMinutes: 10 } })).json.id;
  setActor(A);
  aPlan = (await call(plansRoute.POST, { body: { ...basePlan, title: "A의 계획" } })).json.id;
  lines.push(
    "# T07 보안 확인 요청·응답 기록 (로컬 테스트 환경)",
    "",
    `- 생성: ${new Date().toISOString()} · 생성기: tests/integration/evidence.test.ts · DB: 로컬 pace_t07_test (테스트 후 비움)`,
    "- 계정 A·B 는 이번 실행에서 만든 일회성 테스트 계정(비밀번호는 무작위, 기록하지 않음). 쿠키 값은 앞 6자 외 가림.",
    "- 요청은 실제 Next.js Route Handler 에 같은 형식의 Request 를 넣어 보낸 것이며 응답은 받은 그대로입니다.",
    "",
    `계정 A 자료: 계획 1건(${aPlan}) · 계정 B 자료: 계획 1건(${bPlan}), 할 일 1건(${bTask})`,
    "",
  );
});

afterAll(async () => {
  fs.mkdirSync("docs/evidence/t07-test-env", { recursive: true });
  fs.writeFileSync(OUT, lines.join("\n") + "\n");
  await truncateAll(); // 일회성 계정·세션 삭제
});

it("① 비로그인 vs 로그인 — 같은 주소·같은 방식", async () => {
  lines.push("## ① 비로그인 요청 거절 (C124) vs 로그인 요청 성공", "");
  const anon = await rec("비로그인: GET /api/plans (쿠키 없음)", "GET /api/plans\n(쿠키 없음)", () => call(plansRoute.GET, { anonymous: true }));
  const ok = await rec("로그인(A): GET /api/plans", `GET /api/plans\nCookie: ${A.cookie}`, () => call(plansRoute.GET));
  expect(anon.status).toBe(401);
  expect(ok.status).toBe(200);
});

it("② 로그아웃 전후 같은 쿠키 (C109·C110·C114)", async () => {
  lines.push("## ② 로그아웃 전 성공 → 로그아웃 → 같은 쿠키로 같은 요청 거절", "");
  const s = await signIn(A.email, A.password);
  const cookie = cookieFrom(s);
  await rec("로그인 직후: GET /api/plans", `GET /api/plans\nCookie: ${cookie}`, () => call(plansRoute.GET, { headers: { cookie } }));
  const out = await authRoute.POST(
    new Request("http://localhost:3200/api/auth/sign-out", { method: "POST", headers: { cookie, origin: "http://localhost:3200", "content-type": "application/json" }, body: "{}" }),
  );
  lines.push("#### 로그아웃: POST /api/auth/sign-out", "", "```text", `HTTP ${out.status}`, mask(await out.text()), mask(`Set-Cookie: ${out.headers.getSetCookie().join(" | ")}`), "```", "");
  const again = await rec("로그아웃 뒤 같은 쿠키: GET /api/plans", `GET /api/plans\nCookie: ${cookie}`, () => call(plansRoute.GET, { headers: { cookie } }));
  expect(again.status).toBe(401);
});

it("③④⑤ A 가 B 의 자료 읽기·수정·삭제 → 404, B 자료 변화 없음 (C117~C122)", async () => {
  lines.push("## ③ 읽기 ④ 수정 ⑤ 삭제 — A 로그인 상태에서 B 의 자료 (성공 요청과 나란히)", "");
  await rec("성공(본인): GET /api/plans/{A 계획}", `GET /api/plans/${aPlan}\nCookie: ${A.cookie}`, () => call(planRoute.GET, { params: { id: aPlan } }));
  const r = await rec("거절: GET /api/plans/{B 계획}", `GET /api/plans/${bPlan}\nCookie: ${A.cookie}`, () => call(planRoute.GET, { params: { id: bPlan } }), bCounts);
  await rec(
    "성공(본인): PATCH /api/plans/{A 계획}",
    `PATCH /api/plans/${aPlan}\nCookie: ${A.cookie}\n\n{"expectedRevision":1,"title":"A의 계획(수정)"}`,
    () => call(planRoute.PATCH, { method: "PATCH", params: { id: aPlan }, body: { expectedRevision: 1, title: "A의 계획(수정)" } }),
  );
  const u = await rec(
    "거절: PATCH /api/plans/{B 계획}",
    `PATCH /api/plans/${bPlan}\nCookie: ${A.cookie}\n\n{"expectedRevision":1,"title":"A가 바꿈"}`,
    () => call(planRoute.PATCH, { method: "PATCH", params: { id: bPlan }, body: { expectedRevision: 1, title: "A가 바꿈" } }),
    bCounts,
  );
  const d = await rec("거절: DELETE /api/tasks/{B 할 일}", `DELETE /api/tasks/${bTask}\nCookie: ${A.cookie}`, () => call(taskRoute.DELETE, { method: "DELETE", params: { id: bTask } }), bCounts);
  for (const x of [r, u, d]) {
    expect(x.status).toBe(404);
    expect(x.before).toBe(x.after);
  }
});

it("반대 방향·위조·목록 (C120·C123·C125)", async () => {
  lines.push("## 반대 방향 (B → A)", "");
  setActor(B);
  const rev = await rec("거절: B 가 GET /api/plans/{A 계획}", `GET /api/plans/${aPlan}\nCookie: ${B.cookie}`, () => call(planRoute.GET, { params: { id: aPlan } }));
  expect(rev.status).toBe(404);
  setActor(A);
  lines.push("## 주소·헤더·본문에 다른 계정을 적은 요청", "");
  const q = await rec(
    "쿼리·헤더에 B 를 적음: GET /api/plans?userId={B}",
    `GET /api/plans?userId=${B.id}\nCookie: ${A.cookie}\nX-User-Id: ${B.id}`,
    () => call(plansRoute.GET, { path: `/api/plans?userId=${B.id}`, headers: { "x-user-id": B.id } }),
  );
  expect(q.text).not.toContain("B의 계획");
  const f = await rec(
    "본문에 B 를 적음: POST /api/plans",
    `POST /api/plans\nCookie: ${A.cookie}\n\n{...계획 필드, "userId":"${B.id}"}`,
    () => call(plansRoute.POST, { body: { ...basePlan, userId: B.id } }),
    bCounts,
  );
  expect(f.status).toBe(400);
});

it("비밀번호 저장·로그인 응답·비밀번호 변경 (C103~C105·C114)", async () => {
  lines.push("## 비밀번호 저장 모습 (일회성 검증 계정, C103·C104)", "");
  const pw = randomPassword();
  const h1 = await signUp("hash-1", { password: pw });
  const h2 = await signUp("hash-2", { password: pw });
  const { rows } = await getPool().query(
    "select u.email, a.provider_id, a.password from accounts a join users u on u.id = a.user_id where a.user_id = any($1) order by u.email",
    [[h1.id, h2.id]],
  );
  lines.push("같은 비밀번호로 가입한 두 일회성 계정의 accounts 행 (형식: 16바이트 솔트 hex : scrypt 64바이트 키 hex)", "", "```text");
  for (const r of rows) lines.push(`${r.email} | ${r.provider_id} | ${r.password}`);
  lines.push("```", "", `두 저장값이 같은가: ${rows[0].password === rows[1].password ? "같음" : "다름"} · 저장값에 입력 비밀번호가 들어 있는가: ${rows.some((r) => r.password.includes(pw)) ? "있음" : "없음"}`, "");
  expect(rows[0].password).not.toBe(rows[1].password);

  lines.push("## 로그인 요청·응답 (C105) — 요청 본문 비밀번호는 기록하지 않음", "");
  const res = await authPost("/sign-in/email", { email: h1.email, password: pw });
  const text = await res.text();
  lines.push("```http", `POST /api/auth/sign-in/email\n\n{"email":"${h1.email}","password":"(가림)"}`, "```", "", "```text", `HTTP ${res.status}`, mask(text), mask(`Set-Cookie: ${res.headers.getSetCookie().join(" | ")}`), "```", "");
  lines.push(`응답 본문·헤더에 비밀번호 원문 포함 여부: ${(text + res.headers.getSetCookie().join("")).includes(pw) ? "포함" : "없음"}`, "");
  expect(text).not.toContain(pw);

  lines.push("## 비밀번호 변경 뒤 이전 세션 거절 (C114)", "");
  const c = cookieFrom(res);
  await rec("변경 전: GET /api/plans", `GET /api/plans\nCookie: ${c}`, () => call(plansRoute.GET, { headers: { cookie: c } }));
  await rec(
    "비밀번호 변경: POST /api/account/password",
    `POST /api/account/password\nCookie: ${c}\n\n{"currentPassword":"(가림)","newPassword":"(가림)"}`,
    () => call(passwordRoute.POST, { headers: { cookie: c }, body: { currentPassword: pw, newPassword: randomPassword() } }),
  );
  const after = await rec("변경 뒤 같은 쿠키: GET /api/plans", `GET /api/plans\nCookie: ${c}`, () => call(plansRoute.GET, { headers: { cookie: c } }));
  expect(after.status).toBe(401);
});
