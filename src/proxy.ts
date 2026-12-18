import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

import { buildCsp, newNonce, staticSecurityHeaders } from "@/lib/security-headers";

function withSecurityHeaders(response: NextResponse, csp: string): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  for (const [k, v] of Object.entries(staticSecurityHeaders({ production: process.env.NODE_ENV === "production" }))) {
    response.headers.set(k, v);
  }
  return response;
}

// Sets the per-request CSP nonce and security headers on every response. The
// /decks session check is optimistic only (cookie presence); pages and actions
// still verify the session against the database via requireUser().
export function proxy(request: NextRequest) {
  const nonce = newNonce();
  const csp = buildCsp(nonce, { dev: process.env.NODE_ENV === "development" });

  const { pathname } = request.nextUrl;
  if ((pathname === "/decks" || pathname.startsWith("/decks/")) && !getSessionCookie(request)) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname);
    return withSecurityHeaders(NextResponse.redirect(url), csp);
  }

  // Next reads the nonce from the request's CSP header and applies it to its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = withSecurityHeaders(NextResponse.next({ request: { headers: requestHeaders } }), csp);
  // Public share links (/d/<token>) are open to anyone with the link but must stay out of search results.
  if (pathname.startsWith("/d/")) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
