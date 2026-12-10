import { NextResponse } from "next/server";
import { deleteAccount } from "@/server/account";
import { handler, PRIVATE_HEADERS, readJson } from "@/server/http";
import { readSession, unauthenticated } from "@/server/session";
import { clearAuthCookies } from "../_cookies";

// 계정 삭제: 본인 세션의 사용자만 대상(요청 본문의 사용자 값은 받지 않음) + 비밀번호 재확인
export const POST = handler(async (req) => {
  const s = await readSession(req.headers);
  if (!s) throw unauthenticated();
  const out = await deleteAccount(s.user.id, await readJson(req));
  return clearAuthCookies(NextResponse.json(out, { headers: PRIVATE_HEADERS }));
});
