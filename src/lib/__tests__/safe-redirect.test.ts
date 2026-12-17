import { describe, expect, it } from "vitest";

import { safeRedirectPath } from "../safe-redirect";

describe("safeRedirectPath", () => {
  it("allows same-site paths", () => {
    for (const p of ["/", "/decks", "/decks/abc?x=1#top", "/a//b"]) expect(safeRedirectPath(p)).toBe(p);
  });

  it("rejects other sites, schemes and control characters", () => {
    const bad = [
      "//evil.example",
      "/\\evil.example",
      "/\\/evil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "evil.example",
      "",
      "/de\ncks",
      "/de\tcks",
      "/de\u0000cks",
      "/a\\b",
    ];
    for (const p of bad) expect(safeRedirectPath(p)).toBe("/decks");
  });

  it("falls back for missing values and honours a custom fallback", () => {
    expect(safeRedirectPath(null)).toBe("/decks");
    expect(safeRedirectPath(undefined, "/x")).toBe("/x");
    expect(safeRedirectPath("//a", "/x")).toBe("/x");
  });
});
