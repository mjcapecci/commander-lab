import { describe, expect, it } from "vitest";

import { operatorFromEnv } from "../operator";

describe("operatorFromEnv", () => {
  it("is empty without env vars", () => {
    expect(operatorFromEnv({})).toEqual({ name: null, contactEmail: null });
  });

  it("reads and trims the name and contact address", () => {
    expect(
      operatorFromEnv({ NEXT_PUBLIC_OPERATOR_NAME: "  Jane Doe ", NEXT_PUBLIC_CONTACT_EMAIL: " jane@example.com " }),
    ).toEqual({ name: "Jane Doe", contactEmail: "jane@example.com" });
  });

  it("treats blank values as unset", () => {
    expect(operatorFromEnv({ NEXT_PUBLIC_OPERATOR_NAME: "  ", NEXT_PUBLIC_CONTACT_EMAIL: "" })).toEqual({
      name: null,
      contactEmail: null,
    });
  });

  it("ignores a contact address that isn't an email", () => {
    expect(operatorFromEnv({ NEXT_PUBLIC_CONTACT_EMAIL: "not an email" }).contactEmail).toBeNull();
    expect(operatorFromEnv({ NEXT_PUBLIC_CONTACT_EMAIL: "javascript:alert(1)" }).contactEmail).toBeNull();
  });

  it("caps the name length", () => {
    expect(operatorFromEnv({ NEXT_PUBLIC_OPERATOR_NAME: "x".repeat(500) }).name).toHaveLength(200);
  });
});
