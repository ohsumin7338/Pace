import { NextResponse, type NextRequest } from "next/server";

/*
 * 빠른 1차 이동(낙관적 검사): 세션 쿠키가 아예 없으면 기록 화면을 그리기 전에 /login 으로 보낸다.
 * 쿠키가 있어도 진짜 판정은 각 화면·API 가 서버에서 DB 세션을 조회해 한다(위조·폐기·만료 쿠키는 거기서 거절).
 */
const PUBLIC = ["/login", "/signup"];
const COOKIE_NAMES = ["pace.session_token", "__Secure-pace.session_token"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasCookie = COOKIE_NAMES.some((n) => req.cookies.has(n));
  if (PUBLIC.includes(pathname)) return NextResponse.next();
  if (!hasCookie) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = {
  // API(자체적으로 401), 정적 파일은 제외
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|txt)$).*)"],
};
