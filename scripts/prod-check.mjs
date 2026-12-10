// 운영 보안 확인 (학생 승인 후 실행). 운영 주소에 실제 HTTP 요청을 보내고 받은 상태·본문을 그대로 기록한다.
// - 검증용 일회성 계정 A·B 를 만들고, 끝나면 계정 삭제 API 로 지운다(실패해도 삭제 시도).
// - 비밀번호는 실행마다 무작위로 만들고 화면·파일 어디에도 남기지 않는다.
// - 쿠키·토큰 값은 앞 6자만 남기고 가린다.
// 사용: node scripts/prod-check.mjs https://pace-t07.vercel.app
import crypto from "node:crypto";
import fs from "node:fs";

const BASE = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https:\/\/pace-t07\.vercel\.app$/.test(BASE)) {
  console.error("usage: node scripts/prod-check.mjs https://pace-t07.vercel.app");
  process.exit(1);
}
const OUT = "docs/evidence/t07-prod/security-http-evidence.md";
const lines = [];
const results = [];
const secrets = [];
const mask = (s) => {
  let t = s
    .replace(/(session_token=)([^;\s"|]{6})[^;\s"|]*/g, "$1$2…(가림)")
    .replace(/("token"\s*:\s*")([^"]{6})[^"]*/g, "$1$2…(가림)");
  for (const x of secrets) t = t.split(x).join("(가림)");
  return t;
};
const clip = (t) => (t.length > 600 ? `${t.slice(0, 600)}…(생략)` : t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pw = () => {
  const p = crypto.randomBytes(24).toString("base64url");
  secrets.push(p);
  return p;
};

async function req(method, path, { cookie, body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    redirect: "manual",
    headers: {
      origin: BASE,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, text, json, setCookie: res.headers.getSetCookie(), headers: res.headers };
}
const cookieOf = (r) => {
  const c = r.setCookie.find((x) => /session_token=/.test(x) && !/Max-Age=0/i.test(x));
  if (!c) throw new Error(`no session cookie (HTTP ${r.status})`);
  return c.split(";")[0];
};

function show(title, reqText, r, extra = "") {
  lines.push(`#### ${title}`, "", "```http", mask(reqText), "```", "", "```text", `HTTP ${r.status}`, mask(clip(r.text)));
  if (r.setCookie?.length) lines.push(mask(`Set-Cookie: ${r.setCookie.join(" | ")}`));
  lines.push("```");
  if (extra) lines.push("", extra);
  lines.push("");
}
function check(name, ok, detail) {
  results.push({ name, ok, detail });
}

const runId = crypto.randomBytes(4).toString("hex");
const A = { email: `pace-verify-a-${runId}@example.test`, password: pw(), name: "검증 A" };
const B = { email: `pace-verify-b-${runId}@example.test`, password: pw(), name: "검증 B" };
const plan = (title) => ({ title, description: "운영 보안 확인용", startDate: "2026-12-11", endDate: "2026-12-12", priority: "low", successCriteria: "확인", estimatedMinutes: 30 });

async function bView() {
  const list = await req("GET", "/api/plans", { cookie: B.cookie });
  const one = await req("GET", `/api/plans/${B.plan}`, { cookie: B.cookie });
  const tasks = await req("GET", `/api/tasks?planId=${B.plan}`, { cookie: B.cookie });
  const plans = Array.isArray(list.json) ? list.json : (list.json?.items ?? list.json?.plans ?? []);
  const taskArr = Array.isArray(tasks.json) ? tasks.json : (tasks.json?.items ?? tasks.json?.tasks ?? []);
  return `B 계획 ${plans.length}건, B 계획 제목 '${one.json?.plan?.title}', B 할 일 ${taskArr.length}건`;
}

async function main() {
  lines.push(
    "# T07 운영 보안 확인 요청·응답 기록",
    "",
    `- 대상: ${BASE} (운영, 새 Neon DB) · 실행: ${new Date().toISOString()} · 생성기: scripts/prod-check.mjs`,
    "- 계정 A·B 는 이번 실행에서 만든 검증용 일회성 계정(`@example.test`, 비밀번호 무작위·기록 안 함). 확인 후 계정 삭제 API 로 삭제.",
    "- 쿠키·토큰 값은 앞 6자 외 가림. 응답은 받은 그대로이며 DB 전후는 B 계정으로 본 B 자료(운영 DB 직접 접속 없음).",
    "",
  );

  // 가입
  lines.push("## 0. 준비 — 검증 계정 가입과 자료 만들기", "");
  for (const [label, u] of [["A", A], ["B", B]]) {
    const r = await req("POST", "/api/auth/sign-up/email", { body: { email: u.email, password: u.password, name: u.name } });
    show(`가입 ${label}: POST /api/auth/sign-up/email`, `POST /api/auth/sign-up/email\n\n{"email":"${u.email}","password":"(가림)","name":"${u.name}"}`, r);
    if (r.status !== 200) throw new Error(`sign-up ${label} ${r.status}`);
    u.cookie = cookieOf(r);
    u.id = r.json?.user?.id;
    const sc = r.setCookie.find((x) => /session_token=/.test(x));
    check(`가입 ${label} 쿠키 속성`, /HttpOnly/i.test(sc) && /SameSite=Lax/i.test(sc) && /Secure/i.test(sc) && /Max-Age=86400/i.test(sc) && /^__Secure-/.test(sc), mask(sc));
    check(`가입 ${label} 응답에 비밀번호 없음`, !(r.text + r.setCookie.join("")).includes(u.password), "");
  }
  const bp = await req("POST", "/api/plans", { cookie: B.cookie, body: plan("B의 계획") });
  B.plan = bp.json?.id;
  const bt = await req("POST", "/api/tasks", { cookie: B.cookie, body: { planId: B.plan, title: "B의 할 일", priority: "low", estimatedMinutes: 10 } });
  B.task = bt.json?.id;
  const ap = await req("POST", "/api/plans", { cookie: A.cookie, body: plan("A의 계획") });
  A.plan = ap.json?.id;
  lines.push(`자료 생성: B 계획 HTTP ${bp.status}, B 할 일 HTTP ${bt.status}, A 계획 HTTP ${ap.status} · A 계획 ${A.plan} · B 계획 ${B.plan} · B 할 일 ${B.task}`, "");
  if (!A.plan || !B.plan || !B.task) throw new Error("data setup failed");

  // ①
  lines.push("## ① 비로그인 요청 거절 vs 로그인 요청 성공 (C124)", "");
  const anon = await req("GET", "/api/plans");
  show("비로그인: GET /api/plans (쿠키 없음)", "GET /api/plans\n(쿠키 없음)", anon, `Cache-Control: ${anon.headers.get("cache-control")} · Vary: ${anon.headers.get("vary")}`);
  const okA = await req("GET", "/api/plans", { cookie: A.cookie });
  show("로그인(A): GET /api/plans", `GET /api/plans\nCookie: ${A.cookie}`, okA);
  check("① 비로그인 401 / 로그인 200", anon.status === 401 && okA.status === 200, `${anon.status} / ${okA.status}`);
  check("① A 목록에 B 자료 없음 (C125)", !okA.text.includes("B의 계획") && !okA.text.includes(B.plan), "");
  const page = await req("GET", "/plans");
  check("① 비로그인 화면 /plans → /login", page.status === 307 && /\/login/.test(page.headers.get("location") ?? ""), `${page.status} ${page.headers.get("location")}`);
  lines.push(`비로그인 화면 요청 GET /plans → HTTP ${page.status}, Location: ${page.headers.get("location")}`, "");

  // ②
  lines.push("## ② 로그아웃 전 성공 → 로그아웃 → 같은 쿠키로 같은 요청 거절 (C109·C110)", "");
  const si = await req("POST", "/api/auth/sign-in/email", { body: { email: A.email, password: A.password } });
  show("로그인(A): POST /api/auth/sign-in/email", `POST /api/auth/sign-in/email\n\n{"email":"${A.email}","password":"(가림)"}`, si);
  check("로그인 응답에 비밀번호 없음 (C105)", !(si.text + si.setCookie.join("")).includes(A.password), "");
  const c2 = cookieOf(si);
  const before = await req("GET", "/api/plans", { cookie: c2 });
  show("로그아웃 전: GET /api/plans", `GET /api/plans\nCookie: ${c2}`, before);
  const so = await req("POST", "/api/auth/sign-out", { cookie: c2, body: {} });
  show("로그아웃: POST /api/auth/sign-out", `POST /api/auth/sign-out\nCookie: ${c2}`, so);
  const after = await req("GET", "/api/plans", { cookie: c2 });
  show("로그아웃 뒤 같은 쿠키: GET /api/plans", `GET /api/plans\nCookie: ${c2}`, after);
  check("② 로그아웃 전 200 / 뒤 401", before.status === 200 && so.status === 200 && after.status === 401, `${before.status} / ${so.status} / ${after.status}`);

  // ③④⑤
  lines.push("## ③ 읽기 ④ 수정 ⑤ 삭제 — A 로그인 상태에서 B 의 자료 (C117~C122)", "");
  const v0 = await bView();
  const r1 = await req("GET", `/api/plans/${A.plan}`, { cookie: A.cookie });
  show("성공(본인): GET /api/plans/{A 계획}", `GET /api/plans/${A.plan}\nCookie: ${A.cookie}`, r1);
  const r2 = await req("GET", `/api/plans/${B.plan}`, { cookie: A.cookie });
  show("거절: GET /api/plans/{B 계획}", `GET /api/plans/${B.plan}\nCookie: ${A.cookie}`, r2);
  const u1 = await req("PATCH", `/api/plans/${A.plan}`, { cookie: A.cookie, body: { expectedRevision: 1, title: "A의 계획(수정)" } });
  show("성공(본인): PATCH /api/plans/{A 계획}", `PATCH /api/plans/${A.plan}\nCookie: ${A.cookie}\n\n{"expectedRevision":1,"title":"A의 계획(수정)"}`, u1);
  const u2 = await req("PATCH", `/api/plans/${B.plan}`, { cookie: A.cookie, body: { expectedRevision: 1, title: "A가 바꿈" } });
  show("거절: PATCH /api/plans/{B 계획}", `PATCH /api/plans/${B.plan}\nCookie: ${A.cookie}\n\n{"expectedRevision":1,"title":"A가 바꿈"}`, u2);
  const d2 = await req("DELETE", `/api/tasks/${B.task}`, { cookie: A.cookie });
  show("거절: DELETE /api/tasks/{B 할 일}", `DELETE /api/tasks/${B.task}\nCookie: ${A.cookie}`, d2);
  const v1 = await bView();
  lines.push(`B 계정으로 본 B 자료 — 거절 요청 전: ${v0}  /  후: ${v1}  →  ${v0 === v1 ? "변경 없음" : "변경됨"}`, "");
  check("③ 본인 읽기 200 / B 읽기 404", r1.status === 200 && r2.status === 404, `${r1.status} / ${r2.status}`);
  check("④ 본인 수정 200 / B 수정 404", u1.status === 200 && u2.status === 404, `${u1.status} / ${u2.status}`);
  check("⑤ B 삭제 404", d2.status === 404, `${d2.status}`);
  check("③④⑤ B 자료 변화 없음 (C122)", v0 === v1 && v1.includes("B의 계획") && v1.includes("B 할 일 1건"), v1);

  // 반대 방향·위조
  lines.push("## 반대 방향 (B → A, C120) · 다른 계정을 적은 요청 (C123)", "");
  const rv = await req("GET", `/api/plans/${A.plan}`, { cookie: B.cookie });
  show("거절: B 가 GET /api/plans/{A 계획}", `GET /api/plans/${A.plan}\nCookie: ${B.cookie}`, rv);
  check("반대 방향 404", rv.status === 404, `${rv.status}`);
  const q = await req("GET", `/api/plans?userId=${B.id}`, { cookie: A.cookie, headers: { "x-user-id": B.id } });
  check("쿼리·헤더 userId 무시", q.status === 200 && !q.text.includes("B의 계획"), `${q.status}`);
  const f = await req("POST", "/api/plans", { cookie: A.cookie, body: { ...plan("위조"), userId: "someone-else" } });
  show("본문에 userId 를 적음: POST /api/plans", `POST /api/plans\nCookie: ${A.cookie}\n\n{...계획 필드, "userId":"someone-else"}`, f);
  check("본문 userId 400", f.status === 400, `${f.status}`);

  // 로그인 실패 문구 (C99)
  lines.push("## 로그인 실패 응답 비교 (C99)", "");
  const nx = await req("POST", "/api/auth/sign-in/email", { body: { email: `pace-verify-none-${runId}@example.test`, password: pw() } });
  show("없는 계정", `POST /api/auth/sign-in/email\n\n{"email":"pace-verify-none-…@example.test","password":"(가림)"}`, nx);
  const wp = await req("POST", "/api/auth/sign-in/email", { body: { email: A.email, password: pw() } });
  show("틀린 비밀번호", `POST /api/auth/sign-in/email\n\n{"email":"${A.email}","password":"(가림)"}`, wp);
  check("없는 계정·틀린 비밀번호 같은 상태·본문", nx.status === wp.status && nx.text === wp.text && nx.status === 401, `${nx.status} / ${wp.status}`);
}

async function cleanup() {
  lines.push("## 정리 — 검증 계정 삭제", "");
  for (const [label, u] of [["A", A], ["B", B]]) {
    if (!u.cookie) {
      lines.push(`${label}: 가입되지 않음`, "");
      continue;
    }
    const d = await req("POST", "/api/account/delete", { cookie: u.cookie, body: { password: u.password, confirmText: "계정 삭제" } });
    show(`계정 삭제 ${label}: POST /api/account/delete`, `POST /api/account/delete\nCookie: ${u.cookie}\n\n{"password":"(가림)","confirmText":"계정 삭제"}`, d);
    check(`계정 삭제 ${label}`, d.status === 200, `${d.status}`);
    const g = await req("GET", "/api/plans", { cookie: u.cookie });
    check(`삭제 뒤 ${label} 쿠키 401`, g.status === 401, `${g.status}`);
  }
  await sleep(61_000); // 로그인 횟수 제한(분당 5회) 창이 지난 뒤 재로그인 확인
  for (const [label, u] of [["A", A], ["B", B]]) {
    if (!u.cookie) continue;
    const s = await req("POST", "/api/auth/sign-in/email", { body: { email: u.email, password: u.password } });
    lines.push(`삭제 뒤 ${label} 재로그인: HTTP ${s.status} ${mask(clip(s.text))}`, "");
    check(`삭제 뒤 ${label} 재로그인 실패`, s.status === 401, `${s.status}`);
  }
}

let failed = null;
try {
  await main();
} catch (e) {
  failed = e;
  lines.push(`**중단:** ${e.message}`, "");
}
await cleanup();
lines.push("## 판정 요약", "", "| 확인 | 결과 | 값 |", "|---|---|---|");
for (const r of results) lines.push(`| ${r.name} | ${r.ok ? "PASS" : "FAIL"} | ${mask(r.detail).replace(/\|/g, "/")} |`);
const text = lines.join("\n") + "\n";
if (secrets.some((s) => text.includes(s))) throw new Error("secret leaked into evidence — not written");
fs.mkdirSync("docs/evidence/t07-prod", { recursive: true });
fs.writeFileSync(OUT, text);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
if (failed) console.log(`ABORTED: ${failed.message}`);
