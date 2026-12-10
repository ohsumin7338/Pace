import { NextResponse } from "next/server";
import { changePassword } from "@/server/account";
import { handler, PRIVATE_HEADERS, readJson } from "@/server/http";
import { readSession, unauthenticated } from "@/server/session";
import { clearAuthCookies } from "../_cookies";

// 비밀번호 변경 → 현재 세션 포함 모든 세션 폐기 → 쿠키 삭제(다시 로그인)
export const POST = handler(async (req) => {
  const s = await readSession(req.headers);
  if (!s) throw unauthenticated();
  const out = await changePassword(s.user.id, req.headers, await readJson(req));
  return clearAuthCookies(NextResponse.json(out, { headers: PRIVATE_HEADERS }));
});
