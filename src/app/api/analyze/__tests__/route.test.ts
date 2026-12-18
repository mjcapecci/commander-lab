import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getDeck: vi.fn(),
  saveAiAnalysis: vi.fn(),
  consumeAiQuota: vi.fn(),
  streamDeckAnalysis: vi.fn(),
  aiBlockedUntilVerified: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/decks", () => ({ getDeck: mocks.getDeck, saveAiAnalysis: mocks.saveAiAnalysis }));
vi.mock("@/lib/ai", () => ({
  consumeAiQuota: mocks.consumeAiQuota,
  streamDeckAnalysis: mocks.streamDeckAnalysis,
}));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  aiBlockedUntilVerified: mocks.aiBlockedUntilVerified,
}));

import { GET, POST } from "../route";

const ORIGIN = "https://lab.example.com";
const analysis = {
  archetype: "A",
  gameplan: "G",
  winConditions: [],
  strengths: [],
  weaknesses: [],
  mulliganGuide: "M",
  earlyTurns: "E",
  keyCards: [],
  suggestions: [],
};

function req(opts: { origin?: string | null; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers = new Headers({ "content-type": "application/json", ...opts.headers });
  const origin = "origin" in opts ? opts.origin : ORIGIN;
  if (origin !== null && origin !== undefined) headers.set("origin", origin);
  return new Request("https://lab.example.com/api/analyze", {
    method: "POST",
    headers,
    body: JSON.stringify("body" in opts ? opts.body : { deckId: "deck1" }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
  mocks.getSession.mockResolvedValue({ user: { id: "u1", emailVerified: true } });
  mocks.getDeck.mockResolvedValue({ entries: [] });
  mocks.aiBlockedUntilVerified.mockReturnValue(false);
  mocks.consumeAiQuota.mockResolvedValue(undefined);
  mocks.saveAiAnalysis.mockResolvedValue(undefined);
  mocks.streamDeckAnalysis.mockImplementation(async function* () {
    yield { type: "section", key: "archetype", value: "A" };
    yield { type: "done", analysis };
  });
});

describe("POST /api/analyze", () => {
  it.each([
    ["a missing Origin", null],
    ["a null Origin", "null"],
    ["a foreign Origin", "https://evil.example.com"],
  ])("rejects %s with 403", async (_name, origin) => {
    const res = await POST(req({ origin }));
    expect(res.status).toBe(403);
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("rejects no session with 401", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await POST(req())).status).toBe(401);
    expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("rejects a bad body with 400", async () => {
    expect((await POST(req({ body: { deckId: 5 } }))).status).toBe(400);
    expect((await POST(req({ body: { deckId: "x", extra: 1 } }))).status).toBe(400);
    expect((await POST(req({ body: { deckId: "x".repeat(101) } }))).status).toBe(400);
    expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("rejects an oversized body with 413", async () => {
    const res = await POST(req({ headers: { "content-length": "999999" } }));
    expect(res.status).toBe(413);
    expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("rejects an unverified email before looking up the deck", async () => {
    mocks.aiBlockedUntilVerified.mockReturnValue(true);
    const res = await POST(req());
    expect(res.status).toBe(403);
    expect(mocks.getDeck).not.toHaveBeenCalled();
    expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("returns 404 for a deck the user doesn't own and looks it up by the session user", async () => {
    mocks.getDeck.mockResolvedValue(null);
    const res = await POST(req());
    expect(res.status).toBe(404);
    expect(mocks.getDeck).toHaveBeenCalledWith("u1", "deck1");
    expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("returns a user-facing error and no stream when the quota is spent", async () => {
    const { AiError } = await import("@/lib/ai-limits");
    mocks.consumeAiQuota.mockRejectedValue(new AiError("Daily AI limit reached."));
    const res = await POST(req());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Daily AI limit reached.");
    expect(mocks.streamDeckAnalysis).not.toHaveBeenCalled();
  });

  it("spends the quota once, after every check, then streams and saves", async () => {
    const order: string[] = [];
    mocks.getSession.mockImplementation(async () => (order.push("session"), { user: { id: "u1", emailVerified: true } }));
    mocks.aiBlockedUntilVerified.mockImplementation(() => (order.push("verified"), false));
    mocks.getDeck.mockImplementation(async () => (order.push("deck"), { entries: [] }));
    mocks.consumeAiQuota.mockImplementation(async () => void order.push("quota"));
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const lines = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
    expect(lines.map((l) => l.type)).toEqual(["section", "done"]);
    expect(order).toEqual(["session", "verified", "deck", "quota"]);
    expect(mocks.consumeAiQuota).toHaveBeenCalledTimes(1);
    expect(mocks.saveAiAnalysis).toHaveBeenCalledWith("u1", "deck1", analysis);
  });

  it("does not save and sends a generic error when the model stream fails", async () => {
    mocks.streamDeckAnalysis.mockImplementation(async function* () {
      yield { type: "section", key: "archetype", value: "A" };
      throw new Error("upstream secret");
    });
    const res = await POST(req());
    const text = await res.text();
    expect(text).not.toContain("secret");
    expect(text).toContain('"type":"error"');
    expect(mocks.saveAiAnalysis).not.toHaveBeenCalled();
  });
});

describe("GET /api/analyze", () => {
  it("returns 405", () => {
    const res = GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });
});
