"use client";
// 브라우저 → 서버 API 호출. 서버 오류 메시지만 사용자에게 보여 주고 내부 정보는 받지 않습니다.
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string>; retries?: number } = {},
): Promise<T> {
  const retries = init.retries ?? 0;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(path, {
        method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
        headers: { ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}) },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: "no-store",
      });
    } catch {
      // 네트워크 오류: 같은 요청(같은 Idempotency-Key)으로 재시도
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw new ApiError(0, "NETWORK", "네트워크 오류로 서버에 요청하지 못했습니다. 연결을 확인하고 다시 시도하세요.");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if ((res.status === 503 || res.status === 502) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      const e = data?.error;
      throw new ApiError(res.status, e?.code ?? "ERROR", e?.message ?? `요청에 실패했습니다 (${res.status}).`, e?.details);
    }
    return data as T;
  }
}

export function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !Array.isArray(e.details)) return {};
  const out: Record<string, string> = {};
  for (const d of e.details as { path?: string; message?: string }[]) if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
  return out;
}
