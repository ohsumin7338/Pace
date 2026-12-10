import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/server/auth";

// Better Auth 엔드포인트: /api/auth/sign-up/email, /sign-in/email, /sign-out, /get-session 등
// 가입·로그인 이메일은 라이브러리 검증 전에 서버에서 앞뒤 공백 제거 + 소문자로 정규화한다.
const NORMALIZE = /\/api\/auth\/sign-(up|in)\/email$/;

async function normalize(req: Request): Promise<Request> {
  if (!NORMALIZE.test(new URL(req.url).pathname)) return req;
  const text = await req.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Request(req, { body: text });
  }
  if (body && typeof body === "object" && typeof (body as { email?: unknown }).email === "string") {
    const b = body as { email: string; name?: unknown };
    b.email = b.email.trim().toLowerCase();
    if (typeof b.name === "string") b.name = b.name.trim();
  }
  const headers = new Headers(req.headers);
  headers.delete("content-length");
  return new Request(req.url, { method: req.method, headers, body: JSON.stringify(body) });
}

export async function GET(req: Request) {
  return toNextJsHandler(getAuth()).GET(req);
}
export async function POST(req: Request) {
  return toNextJsHandler(getAuth()).POST(await normalize(req));
}
