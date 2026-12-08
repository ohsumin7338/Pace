import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new AppError(404, "NOT_FOUND", `${what}을(를) 찾을 수 없습니다.`);
export const conflict = (code: string, message: string, details?: unknown) => new AppError(409, code, message, details);
export const badRequest = (message: string, details?: unknown) => new AppError(400, "VALIDATION_ERROR", message, details);

export type ErrorBody = { error: { code: string; message: string; details?: unknown } };

/** 브라우저에 노출해도 안전한 오류 본문으로 변환 (SQL·스택·접속 문자열 미포함) */
export function toErrorBody(e: unknown): { status: number; body: ErrorBody } {
  if (e instanceof AppError) {
    return { status: e.status, body: { error: { code: e.code, message: e.message, details: e.details } } };
  }
  if (e instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: e.issues[0]?.message ?? "입력값이 올바르지 않습니다.",
          details: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
    };
  }
  const pgCode = pgErrorCode(e);
  if (pgCode === "23503") return { status: 400, body: { error: { code: "INVALID_REFERENCE", message: "존재하지 않는 대상을 참조했습니다." } } };
  if (pgCode === "23505") return { status: 409, body: { error: { code: "DUPLICATE", message: "이미 존재하는 기록과 충돌합니다." } } };
  if (pgCode === "23514" || pgCode === "22P02" || pgCode === "22007" || pgCode === "22008")
    return { status: 400, body: { error: { code: "CONSTRAINT_VIOLATION", message: "데이터 규칙에 맞지 않는 값입니다." } } };
  if (pgCode === "40001" || pgCode === "40P01")
    return { status: 409, body: { error: { code: "RETRY", message: "동시에 처리 중인 요청이 있습니다. 다시 시도하세요." } } };
  if (isDbUnavailable(e))
    return { status: 503, body: { error: { code: "DB_UNAVAILABLE", message: "데이터베이스에 연결할 수 없습니다. 잠시 후 다시 시도하세요." } } };
  console.error("[pace] unexpected error", e instanceof Error ? e.message : e);
  return { status: 500, body: { error: { code: "INTERNAL", message: "서버 오류가 발생했습니다." } } };
}

export function pgErrorCode(e: unknown): string | undefined {
  let cur: unknown = e;
  for (let i = 0; i < 4 && cur; i++) {
    const c = (cur as { code?: unknown }).code;
    if (typeof c === "string" && /^[0-9A-Z]{5}$/.test(c)) return c;
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}

export function isDbUnavailable(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; i < 4 && cur; i++) {
    const c = (cur as { code?: unknown }).code;
    const name = (cur as { name?: unknown }).name;
    if (c === "ECONNREFUSED" || c === "ENOTFOUND" || c === "ETIMEDOUT" || c === "57P01" || c === "08006" || c === "08001") return true;
    if (name === "DatabaseConfigError") return true;
    const msg = cur instanceof Error ? cur.message : "";
    if (/timeout exceeded when trying to connect|Connection terminated/i.test(msg)) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}
