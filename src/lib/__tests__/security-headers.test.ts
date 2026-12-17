import { describe, expect, it } from "vitest";

import { buildCsp, newNonce, staticSecurityHeaders } from "../security-headers";

describe("buildCsp", () => {
  const csp = buildCsp("abc123", { dev: false });

  it("allows scripts only with the nonce", () => {
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("allows eval only in development", () => {
    expect(buildCsp("n", { dev: true })).toContain("'unsafe-eval'");
  });

  it("locks down framing, objects, base and forms", () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toMatch(/form-action 'self' [^;]*accounts\.google\.com[^;]*discord\.com/);
  });

  it("allows card images from Scryfall", () => {
    expect(csp).toContain("img-src 'self' data: https://cards.scryfall.io https://svgs.scryfall.io");
  });
});

describe("newNonce", () => {
  it("is unique per call", () => {
    expect(newNonce()).not.toBe(newNonce());
  });
});

describe("staticSecurityHeaders", () => {
  it("sets HSTS in production only", () => {
    expect(staticSecurityHeaders({ production: true })["Strict-Transport-Security"]).toBeTruthy();
    expect(staticSecurityHeaders({ production: false })["Strict-Transport-Security"]).toBeUndefined();
  });

  it("sets the other headers", () => {
    const h = staticSecurityHeaders({ production: false });
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
  });
});
