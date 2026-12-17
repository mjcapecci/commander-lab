import { describe, expect, it } from "vitest";

import { EnvError, parseEnv } from "../env";

const good = "x".repeat(32);

function failure(env: Record<string, string | undefined>, production = true) {
  try {
    parseEnv(env, { production });
  } catch (e) {
    return e as EnvError;
  }
  throw new Error("expected parseEnv to throw");
}

describe("parseEnv", () => {
  it("accepts a minimal development environment", () => {
    expect(() => parseEnv({}, { production: false })).not.toThrow();
  });

  it("treats blank values as unset", () => {
    expect(() =>
      parseEnv({ ANTHROPIC_API_KEY: "", GOOGLE_CLIENT_ID: "", DATABASE_URL: "  " }, { production: false }),
    ).not.toThrow();
  });

  it("requires a 32 character secret in production", () => {
    expect(failure({}).variables).toEqual(["BETTER_AUTH_SECRET"]);
    expect(failure({ BETTER_AUTH_SECRET: "short" }).variables).toEqual(["BETTER_AUTH_SECRET"]);
    expect(() => parseEnv({ BETTER_AUTH_SECRET: good }, { production: true })).not.toThrow();
  });

  it("keeps the API key and OAuth credentials optional", () => {
    expect(() => parseEnv({ BETTER_AUTH_SECRET: good }, { production: true })).not.toThrow();
  });

  it("lists every bad variable by name and never a value", () => {
    const err = failure({
      BETTER_AUTH_SECRET: "tiny-secret-value",
      DATABASE_URL: "not a url secret-ish",
      BETTER_AUTH_URL: "nope",
      GOOGLE_CLIENT_ID: "id-only",
    });
    expect(err.variables.sort()).toEqual(["BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "DATABASE_URL", "GOOGLE_CLIENT_SECRET"]);
    expect(err.message).toContain("DATABASE_URL");
    for (const v of ["tiny-secret-value", "secret-ish", "nope", "id-only"]) expect(err.message).not.toContain(v);
  });
});
