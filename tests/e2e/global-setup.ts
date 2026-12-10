// E2E 준비: 로컬 pace_t07_e2e 초기화 → 실제 가입 API 로 E2E 전용 계정 A·B 생성 → 세션 쿠키를 storageState 로 저장.
// 비밀번호는 실행마다 무작위이며 파일에 쓰지 않고 이 실행의 환경변수로만 워커에 전달한다.
import crypto from "node:crypto";
import fs from "node:fs";
// @ts-ignore — plain ESM script
import { migrate } from "../../scripts/migrate.mjs";
import { e2eDatabaseUrl } from "../support/e2e-db";

const BASE = "http://localhost:3200";

async function signUp(label: string) {
  const email = `e2e-${label}-${crypto.randomUUID().slice(0, 8)}@example.test`;
  const password = `E2e-${crypto.randomBytes(12).toString("base64url")}`;
  const r = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": `198.51.100.${label === "a" ? 1 : 2}` },
    body: JSON.stringify({ email, password, name: `E2E ${label.toUpperCase()}` }),
  });
  if (!r.ok) throw new Error(`E2E sign-up failed: ${r.status}`);
  const c = r.headers.getSetCookie().find((x) => x.includes("session_token="))!;
  const [pair] = c.split(";");
  const eq = pair.indexOf("=");
  const state = {
    cookies: [{ name: pair.slice(0, eq), value: pair.slice(eq + 1), domain: "localhost", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" as const }],
    origins: [],
  };
  fs.mkdirSync("test-results/.auth", { recursive: true });
  fs.writeFileSync(`test-results/.auth/${label}.json`, JSON.stringify(state));
  return { email, password };
}

export default async function setup() {
  await migrate(e2eDatabaseUrl(), { reset: true, log: () => {} });
  const a = await signUp("a");
  const b = await signUp("b");
  process.env.E2E_A_EMAIL = a.email;
  process.env.E2E_A_PASSWORD = a.password;
  process.env.E2E_B_EMAIL = b.email;
}
