import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "sh_session";
const AUTH_PAGES = ["/login", "/register"];

/**
 * Optimistic redirect only: checks that a session cookie *exists*. It does not prove the session
 * is valid. Real authorization happens server-side in getWorkspaceContext() on every page and API call.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasCookie = request.cookies.has(SESSION_COOKIE);

  if (AUTH_PAGES.includes(pathname) && hasCookie) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  // Invite pages render their own sign-in guidance for signed-out visitors.
  if (pathname.startsWith("/invite/")) return NextResponse.next();
  if (!AUTH_PAGES.includes(pathname) && pathname !== "/" && !hasCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
