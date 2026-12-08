// 실제 Next.js Route Handler 함수를 Request 객체로 호출 (HTTP 계층 + 검증 + DB 트랜잭션 전체 경로)
type RouteFn = (req: Request, ctx: any) => Promise<Response>;

export async function call(
  fn: RouteFn,
  opts: { method?: string; path?: string; body?: unknown; params?: Record<string, string>; headers?: Record<string, string> } = {},
) {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  let body: string | undefined;
  if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers["content-type"] = "application/json";
    headers["content-length"] = String(new TextEncoder().encode(body).length);
  }
  const req = new Request(`http://localhost${opts.path ?? "/api/x"}`, { method, headers, body });
  const res = await fn(req, { params: Promise.resolve(opts.params ?? {}) });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers, text };
}
