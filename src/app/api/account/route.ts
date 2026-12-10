import { getAccount } from "@/server/account";
import { handler, PRIVATE_HEADERS } from "@/server/http";
import { readSession, unauthenticated } from "@/server/session";
import { NextResponse } from "next/server";

// 현재 계정·세션 정보 (세션 토큰 원문은 응답에 넣지 않음)
export const GET = handler(async (req) => {
  const s = await readSession(req.headers);
  if (!s) throw unauthenticated();
  return NextResponse.json(await getAccount(s.user.id, s.session.id), { headers: PRIVATE_HEADERS });
});
