// 테스트 전용 계정: 실제 가입 API(Better Auth 라우트)로 만들고, 응답 Set-Cookie 의 세션 쿠키를 돌려준다.
// 비밀번호는 실행마다 무작위로 만들며 저장소·출력에 남기지 않는다.
import crypto from "node:crypto";
import * as authRoute from "@/app/api/auth/[...all]/route";

export type TestUser = { id: string; email: string; name: string; password: string; cookie: string };

export function randomPassword() {
  return `T-${crypto.randomBytes(12).toString("base64url")}`;
}

export function cookieFrom(res: Response): string {
  const set = res.headers.getSetCookie();
  const tok = set.find((c) => /(^|-)pace\.session_token=/.test(c));
  if (!tok) throw new Error(`no session cookie (status ${res.status})`);
  return tok.split(";")[0];
}

let ipSeq = 0;
/** 요청마다 다른 문서용 IP(198.18.0.0/15) — 횟수 제한 검증 테스트만 고정 IP 를 직접 준다 */
const nextIp = () => {
  ipSeq++;
  return `198.18.${(ipSeq >> 8) & 255}.${ipSeq & 255}`;
};

export async function authPost(path: string, body: unknown, headers: Record<string, string> = {}) {
  const req = new Request(`http://localhost:3200/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3200", "x-forwarded-for": nextIp(), ...headers },
    body: JSON.stringify(body),
  });
  return authRoute.POST(req);
}

export async function signUp(label: string, over: Partial<{ email: string; password: string; name: string }> = {}): Promise<TestUser> {
  const email = over.email ?? `${label}-${crypto.randomUUID().slice(0, 8)}@example.test`;
  const password = over.password ?? randomPassword();
  const name = over.name ?? `테스트 ${label}`;
  const res = await authPost("/sign-up/email", { email, password, name });
  if (res.status !== 200) throw new Error(`sign-up failed ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { user: { id: string } };
  return { id: json.user.id, email: email.trim().toLowerCase(), name, password, cookie: cookieFrom(res) };
}

export async function signIn(email: string, password: string) {
  return authPost("/sign-in/email", { email, password });
}

export const as = (u: { cookie: string }) => ({ cookie: u.cookie });
