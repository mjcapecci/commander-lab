/** Where OAuth sign-in may send a form post or redirect (form-action covers redirects too). */
const OAUTH_ORIGINS = ["https://accounts.google.com", "https://discord.com"];

export function newNonce(): string {
  return btoa(crypto.randomUUID());
}

export function buildCsp(nonce: string, opts: { dev: boolean }): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (React style props) need 'unsafe-inline'; scripts stay nonce-only.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://cards.scryfall.io https://svgs.scryfall.io",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${OAUTH_ORIGINS.join(" ")}`,
    "frame-ancestors 'none'",
  ];
  return directives.join("; ");
}

/** Headers set on every response besides the CSP. */
export function staticSecurityHeaders(opts: { production: boolean }): Record<string, string> {
  return {
    ...(opts.production ? { "Strict-Transport-Security": "max-age=63072000; includeSubDomains" } : {}),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };
}
