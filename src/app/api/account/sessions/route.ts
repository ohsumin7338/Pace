import { NextResponse } from "next/server";
import { revokeOtherSessions } from "@/server/account";
import { handler, PRIVATE_HEADERS } from "@/server/http";
import { readSession, unauthenticated } from "@/server/session";

// 이 기기를 제외한 다른 세션 모두 종료
export const DELETE = handler(async (req) => {
  const s = await readSession(req.headers);
  if (!s) throw unauthenticated();
  return NextResponse.json(await revokeOtherSessions(s.user.id, s.session.id), { headers: PRIVATE_HEADERS });
});
