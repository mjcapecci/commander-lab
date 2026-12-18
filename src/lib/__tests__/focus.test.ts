import { describe, expect, it } from "vitest";

import { tabKeyTarget, wrapIndex } from "../focus";

describe("wrapIndex", () => {
  it("wraps both ways", () => {
    expect(wrapIndex(2, 1, 3)).toBe(0);
    expect(wrapIndex(0, -1, 3)).toBe(2);
    expect(wrapIndex(1, 1, 3)).toBe(2);
  });
  it("handles an empty list", () => expect(wrapIndex(0, 1, 0)).toBe(0));
});

describe("tabKeyTarget", () => {
  it("maps arrow, Home and End keys", () => {
    expect(tabKeyTarget("ArrowRight", 2, 3)).toBe(0);
    expect(tabKeyTarget("ArrowLeft", 0, 3)).toBe(2);
    expect(tabKeyTarget("Home", 2, 3)).toBe(0);
    expect(tabKeyTarget("End", 0, 3)).toBe(2);
  });
  it("ignores other keys", () => expect(tabKeyTarget("a", 0, 3)).toBeNull());
});
