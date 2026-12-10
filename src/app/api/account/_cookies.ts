import type { NextResponse } from "next/server";

/** 세션 쿠키 삭제 (개발: pace.*, 운영 HTTPS: __Secure-pace.*) */
export function clearAuthCookies(res: NextResponse) {
  const secure = process.env.NODE_ENV === "production";
  for (const base of ["pace.session_token", "pace.session_data", "pace.dont_remember"]) {
    const name = secure ? `__Secure-${base}` : base;
    res.cookies.set(name, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax", secure });
  }
  return res;
}
