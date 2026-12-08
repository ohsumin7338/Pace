import "server-only";
import { notFound } from "next/navigation";
import { ZodError } from "zod";
import { AppError } from "./errors";

/** 서버 컴포넌트용: 404/잘못된 ID 는 not-found 화면으로, 그 외 오류는 error.tsx(재시도)로 */
export async function orNotFound<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if ((e instanceof AppError && e.status === 404) || e instanceof ZodError) notFound();
    throw e;
  }
}

export type SP = Promise<Record<string, string | string[] | undefined>>;
export async function flatParams(sp: SP): Promise<Record<string, string>> {
  const raw = await sp;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (s !== undefined && s !== "") out[k] = s;
  }
  return out;
}

export function qs(params: Record<string, string | undefined | null>) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : "";
}
