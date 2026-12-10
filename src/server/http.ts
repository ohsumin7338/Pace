import { unstable_rethrow } from "next/navigation";
import "server-only";
import { NextResponse } from "next/server";
import { AppError, toErrorBody } from "./errors";
import { requireApiUser, type SessionUser } from "./session";

export const MAX_BODY_BYTES = 32 * 1024;

// 남용 완화: 인스턴스 메모리 기반 고정 창 요청 제한 (서버리스에서는 인스턴스별로 동작하는 완화책)
const WINDOW_MS = 60_000;
const WRITE_LIMIT = Number(process.env.PACE_WRITE_LIMIT_PER_MIN ?? 120);
const buckets = new Map<string, { start: number; count: number }>();

function clientKey(req: Request) {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "local";
}

function rateLimit(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const key = clientKey(req);
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.start > WINDOW_MS) {
    buckets.set(key, { start: now, count: 1 });
    if (buckets.size > 5000) buckets.clear();
    return;
  }
  b.count++;
  if (b.count > WRITE_LIMIT) throw new AppError(429, "RATE_LIMITED", "요청이 너무 많습니다. 잠시 후 다시 시도하세요.");
}

export async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) throw new AppError(413, "PAYLOAD_TOO_LARGE", "요청 본문이 너무 큽니다.");
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("application/json")) throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "JSON 요청만 허용됩니다.");
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES)
    throw new AppError(413, "PAYLOAD_TOO_LARGE", "요청 본문이 너무 큽니다.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(400, "INVALID_JSON", "JSON 형식이 올바르지 않습니다.");
  }
}

type Ctx<P> = { params: Promise<P> };

export function handler<P = Record<string, string>>(fn: (req: Request, params: P) => Promise<Response | unknown>) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      rateLimit(req);
      const params = ctx?.params ? await ctx.params : ({} as P);
      const out = await fn(req, params);
      if (out instanceof Response) return out;
      return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      // Next.js 내부 제어 신호(프리렌더 중단 등)는 오류로 바꾸지 않고 그대로 던짐
      unstable_rethrow(e);
      const { status, body } = toErrorBody(e);
      return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
    }
  };
}

/** 사용자별 응답: 공유 캐시에 저장하지 않음 */
export const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", Vary: "Cookie" } as const;

/**
 * 보호된 API: 1) 세션 확인(없으면 401) 2) 서버가 확인한 user 를 핸들러에 전달.
 * 핸들러는 URL·쿼리·헤더·본문의 사용자 값이 아니라 이 user.id 로만 소유권을 판단한다.
 */
export function authed<P = Record<string, string>>(
  fn: (req: Request, params: P, user: SessionUser) => Promise<Response | unknown>,
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      rateLimit(req);
      const user = await requireApiUser(req);
      const params = ctx?.params ? await ctx.params : ({} as P);
      const out = await fn(req, params, user);
      if (out instanceof Response) {
        for (const [k, v] of Object.entries(PRIVATE_HEADERS)) out.headers.set(k, v);
        return out;
      }
      return NextResponse.json(out, { headers: PRIVATE_HEADERS });
    } catch (e) {
      unstable_rethrow(e);
      const { status, body } = toErrorBody(e);
      return NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
    }
  };
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

export function searchParamsObject(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  new URL(req.url).searchParams.forEach((v, k) => {
    if (v !== "") out[k] = v;
  });
  return out;
}
