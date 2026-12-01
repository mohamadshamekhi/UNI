import { NextResponse, type NextRequest } from "next/server";
import { REFRESH_COOKIE } from "@uni/shared/bff/session";

/** Coarse gate: no session cookie → login. Real authorization is always enforced by the API. */
export function proxy(req: NextRequest) {
  if (req.cookies.has(REFRESH_COOKIE)) return NextResponse.next();
  const url = new URL("/login", req.url);
  url.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|api|_next/static|_next/image|favicon.ico).*)"],
};
