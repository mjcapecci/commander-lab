import { afterEach, describe, expect, it, vi } from "vitest";

import { AiError } from "../ai-limits";
import { toUserMessage, UserError } from "../errors";

describe("toUserMessage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("passes through UserError and AiError messages", () => {
    expect(toUserMessage(new UserError("Deck not found."))).toBe("Deck not found.");
    expect(toUserMessage(new AiError("AI is busy today."))).toBe("AI is busy today.");
  });

  it("hides and logs anything else", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Error('relation "deck" does not exist: select * from deck');
    expect(toUserMessage(err)).toBe("Something went wrong.");
    expect(toUserMessage("boom")).toBe("Something went wrong.");
    expect(log).toHaveBeenCalledWith(err);
  });
});
