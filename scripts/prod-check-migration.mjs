// 이관 후 확인(운영, 읽기 요청만): 검증용 일회성 계정으로 이관된 계획 id 를 읽기 → 404 인지, 목록이 비었는지 확인 후 검증 계정 삭제.
// 학생 자료에는 읽기(GET)만 보낸다. 계획 id 는 T06 내보내기 파일에서 읽고, 내용(제목 등)은 출력하지 않는다. 비밀번호는 무작위·미기록.
// 사용: node scripts/prod-check-migration.mjs https://pace-t07.vercel.app <T06 내보내기 파일>
import crypto from "node:crypto";
import fs from "node:fs";
const [BASE, file] = process.argv.slice(2);
if (BASE !== "https://pace-t07.vercel.app" || !file) process.exit(2);
const ids = JSON.parse(fs.readFileSync(file, "utf8")).data.plans.map((p) => p.id);
const req = async (method, path, { cookie, body } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, text: await r.text(), setCookie: r.headers.getSetCookie() };
};
const email = `pace-verify-m-${crypto.randomBytes(4).toString("hex")}@example.test`;
const password = crypto.randomBytes(24).toString("base64url");
const s = await req("POST", "/api/auth/sign-up/email", { body: { email, password, name: "검증 M" } });
console.log(`검증 계정 가입: HTTP ${s.status}`);
const cookie = s.setCookie.find((x) => /session_token=/.test(x))?.split(";")[0];
try {
  for (const id of ids) console.log(`GET /api/plans/{이관된 계획 ${id.slice(0, 8)}…} → HTTP ${(await req("GET", `/api/plans/${id}`, { cookie })).status}`);
  const list = await req("GET", "/api/plans", { cookie });
  console.log(`검증 계정 GET /api/plans → HTTP ${list.status}, 계획 ${JSON.parse(list.text).items.length}건, 이관 id 포함: ${ids.some((i) => list.text.includes(i)) ? "있음" : "없음"}`);
  console.log(`비로그인 GET /api/plans/{이관된 계획} → HTTP ${(await req("GET", `/api/plans/${ids[0]}`)).status}`);
} finally {
  const d = await req("POST", "/api/account/delete", { cookie, body: { password, confirmText: "계정 삭제" } });
  console.log(`검증 계정 삭제: HTTP ${d.status}`);
  console.log(`삭제 뒤 같은 쿠키: HTTP ${(await req("GET", "/api/plans", { cookie })).status}`);
}
