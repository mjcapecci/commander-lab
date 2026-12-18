import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { DeckAnalysisAI } from "@/db/schema";

import { analysisNdjson, assembleAnalysis, completeFields, parseAnalysisEvent, type AnalysisEvent } from "../analysis-stream";
import { isOwnOrigin } from "../request-origin";

const analysis: DeckAnalysisAI = {
  archetype: 'Go-wide "tokens"',
  gameplan: "Make {many} guys, [then] swing.",
  winConditions: ["Overrun"],
  strengths: ["Fast"],
  weaknesses: ["Wraths"],
  mulliganGuide: "Two lands and a drop.",
  earlyTurns: "Curve out.",
  keyCards: [{ name: "Anointed Procession", why: "Doubles tokens" }],
  suggestions: [{ action: "add", card: "Sol Ring", reason: "Ramp" }],
};

const Schema = z.object({
  archetype: z.string(),
  gameplan: z.string(),
  winConditions: z.array(z.string()),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  mulliganGuide: z.string(),
  earlyTurns: z.string(),
  keyCards: z.array(z.object({ name: z.string(), why: z.string() })),
  suggestions: z.array(z.object({ action: z.enum(["add", "cut"]), card: z.string(), reason: z.string() })),
});

async function* chunked(text: string, size: number) {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}

async function collect<T>(it: AsyncIterable<T>) {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe("completeFields", () => {
  it("returns only finished values", () => {
    expect(completeFields('{"archetype":"Voltr')).toEqual([]);
    expect(completeFields('{"archetype":"Voltron","gameplan":"Hit')).toEqual([["archetype", "Voltron"]]);
    expect(completeFields('{"a":"x","list":["one","tw')).toEqual([["a", "x"]]);
    expect(completeFields('{"list":["one","two"],"b":')).toEqual([["list", ["one", "two"]]]);
  });

  it("is not fooled by brackets, quotes and escapes inside strings", () => {
    const text = JSON.stringify(analysis);
    expect(completeFields(text).map(([k]) => k)).toEqual(Object.keys(analysis));
    expect(completeFields(text)[0]).toEqual(["archetype", 'Go-wide "tokens"']);
    expect(completeFields(text)[1]).toEqual(["gameplan", "Make {many} guys, [then] swing."]);
  });

  it("handles nested objects in arrays", () => {
    const fields = completeFields('{"keyCards":[{"name":"A","why":"b"},{"name":"C"');
    expect(fields).toEqual([]);
    expect(completeFields('{"keyCards":[{"name":"A","why":"b"}],"x"')).toEqual([
      ["keyCards", [{ name: "A", why: "b" }]],
    ]);
  });
});

describe("assembleAnalysis", () => {
  it("emits each section once, in order, then done", async () => {
    const events = await collect(assembleAnalysis(chunked(JSON.stringify(analysis), 7), Schema));
    const sections = events.filter((e) => e.type === "section");
    expect(sections.map((e) => (e as { key: string }).key)).toEqual(Object.keys(analysis));
    expect(events.at(-1)).toEqual({ type: "done", analysis });
    expect(events.filter((e) => e.type === "done")).toHaveLength(1);
  });

  it("emits a section before later text arrives", async () => {
    const text = JSON.stringify(analysis);
    const cut = text.indexOf('"gameplan"') + 5;
    const seen: string[] = [];
    async function* two() {
      yield text.slice(0, cut);
      yield text.slice(cut);
    }
    const gen = assembleAnalysis(two(), Schema);
    const first = await gen.next();
    seen.push((first.value as { key: string }).key);
    expect(seen).toEqual(["archetype"]);
  });

  it("throws and never emits done when the final output is invalid", async () => {
    const bad = JSON.stringify({ ...analysis, suggestions: [{ action: "swap", card: "x", reason: "y" }] });
    const events: AnalysisEvent[] = [];
    await expect(
      (async () => {
        for await (const e of assembleAnalysis(chunked(bad, 20), Schema)) events.push(e);
      })(),
    ).rejects.toThrow();
    expect(events.some((e) => e.type === "done")).toBe(false);
  });

  it("throws on truncated output", async () => {
    const text = JSON.stringify(analysis).slice(0, 80);
    await expect(collect(assembleAnalysis(chunked(text, 10), Schema))).rejects.toThrow();
  });
});

describe("analysisNdjson", () => {
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const text = await new Response(stream).text();
    return text.split("\n").filter(Boolean).map((l) => parseAnalysisEvent(l));
  };

  it("saves once, before done, when the stream completes", async () => {
    const save = vi.fn(async () => {});
    const out = await read(analysisNdjson(assembleAnalysis(chunked(JSON.stringify(analysis), 11), Schema), save, () => "x"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(analysis);
    expect(out.at(-1)?.type).toBe("done");
  });

  it("does not save and sends a user-facing error when the stream fails", async () => {
    const save = vi.fn(async () => {});
    async function* broken() {
      yield JSON.stringify(analysis).slice(0, 60);
      throw new Error("secret upstream detail");
    }
    const out = await read(analysisNdjson(assembleAnalysis(broken(), Schema), save, () => "Try again."));
    expect(save).not.toHaveBeenCalled();
    expect(out.at(-1)).toEqual({ type: "error", message: "Try again." });
    expect(JSON.stringify(out)).not.toContain("secret");
  });

  it("survives the client cancelling mid-stream", async () => {
    const save = vi.fn(async () => {});
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    async function* slow() {
      yield { type: "section", key: "archetype", value: "A" } as AnalysisEvent;
      await new Promise((r) => setTimeout(r, 10));
      throw new Error("late failure");
    }
    const stream = analysisNdjson(slow(), save, () => "x");
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 40));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("reports an error if saving fails", async () => {
    const save = vi.fn(async () => {
      throw new Error("db down");
    });
    const out = await read(analysisNdjson(assembleAnalysis(chunked(JSON.stringify(analysis), 50), Schema), save, () => "Oops"));
    expect(out.some((e) => e?.type === "done")).toBe(false);
    expect(out.at(-1)).toEqual({ type: "error", message: "Oops" });
  });
});

describe("isOwnOrigin", () => {
  const env = { BETTER_AUTH_URL: "https://lab.example.com/" };
  it("accepts only the configured origin", () => {
    expect(isOwnOrigin("https://lab.example.com", env)).toBe(true);
    expect(isOwnOrigin("https://evil.example.com", env)).toBe(false);
    expect(isOwnOrigin("http://lab.example.com", env)).toBe(false);
    expect(isOwnOrigin(null, env)).toBe(false);
    expect(isOwnOrigin("null", env)).toBe(false);
  });

  it("rejects a port mismatch and a suffix host", () => {
    expect(isOwnOrigin("https://lab.example.com:8443", env)).toBe(false);
    expect(isOwnOrigin("https://lab.example.com.evil.com", env)).toBe(false);
  });

  it("rejects everything in production when BETTER_AUTH_URL is unset", () => {
    expect(isOwnOrigin("http://localhost:3000", { NODE_ENV: "production" })).toBe(false);
    expect(isOwnOrigin("https://lab.example.com", { NODE_ENV: "production" })).toBe(false);
  });

  it("falls back to localhost:3000 outside production", () => {
    expect(isOwnOrigin("http://localhost:3000", {})).toBe(true);
    expect(isOwnOrigin("http://localhost:4000", {})).toBe(false);
  });
});
