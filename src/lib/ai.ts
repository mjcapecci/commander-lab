import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import { db } from "@/db";
import type { DeckAnalysisAI } from "@/db/schema";

import { AiError, assertPromptWithinBudget, consumeQuota, promptBudget } from "./ai-limits";
import type { DeckReport } from "./analysis";
import { assembleAnalysis, type AnalysisEvent } from "./analysis-stream";
import { trimHistory, type ChatTurn } from "./chat";
import type { DeckEntry } from "./deck-types";

const MODEL = "claude-opus-5-5";

let client: Anthropic | undefined;
const anthropic = () => (client ??= new Anthropic());

export { AiError };

/** Per-user and global daily caps; see `consumeQuota`. */
export async function consumeAiQuota(userId: string) {
  await consumeQuota(db, userId);
}

// ---------------------------------------------------------------------------
// Shared request helper: structured output + server-side refusal fallback.
// ---------------------------------------------------------------------------

async function structured<T extends z.ZodType>(opts: {
  schema: T;
  system: string;
  content: Anthropic.Beta.BetaContentBlockParam[];
  effort: "low" | "medium" | "high";
}): Promise<z.infer<T>> {
  if (!process.env.ANTHROPIC_API_KEY) throw new AiError("AI features are not configured (missing ANTHROPIC_API_KEY).");
  assertPromptWithinBudget({ system: opts.system, content: opts.content });
  try {
    const response = await anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
      system: opts.system,
      messages: [{ role: "user", content: opts.content }],
    });
    if (response.stop_reason === "refusal") throw new AiError("The AI declined this request.");
    if (response.stop_reason === "max_tokens") throw new AiError("The AI response was cut off. Try again.");
    if (!response.parsed_output) throw new AiError("The AI returned an unexpected response. Try again.");
    return response.parsed_output;
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err instanceof Anthropic.RateLimitError) throw new AiError("The AI service is busy. Try again in a minute.");
    if (err instanceof Anthropic.AuthenticationError) throw new AiError("AI is misconfigured (invalid API key).");
    if (err instanceof Anthropic.APIError) throw new AiError(`AI request failed (${err.status ?? "network"}).`);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 1) Decklist image -> structured list
// ---------------------------------------------------------------------------

const ExtractedDeck = z.object({
  deckName: z.string().nullable().describe("Deck title if visible, else null"),
  commanders: z.array(z.string()).describe("Commander card name(s), if identifiable"),
  cards: z.array(z.object({ name: z.string(), quantity: z.number().int() })),
  uncertain: z.array(z.string()).describe("Names you could not read confidently, as best guesses"),
});
export type ExtractedDeck = z.infer<typeof ExtractedDeck>;

export type ImageInput = { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif" };

export async function extractDecklistFromImages(images: ImageInput[]): Promise<ExtractedDeck> {
  return structured({
    schema: ExtractedDeck,
    effort: "medium",
    system:
      "You transcribe Magic: The Gathering Commander decklists from images: screenshots of deckbuilding sites, photos of printed or handwritten lists, or photos of physical cards laid out on a table. Use exact, official English card names with correct spelling and punctuation. Put the commander(s) in `commanders` and not in `cards`. Include basic lands with their quantities. If the images are photos of physical cards, list each distinct card you can identify. Do not invent cards that are not shown.",
    content: [
      ...images.map(
        (img): Anthropic.Beta.BetaImageBlockParam => ({
          type: "image",
          source: { type: "base64", media_type: img.mediaType, data: img.data },
        }),
      ),
      {
        type: "text",
        text:
          images.length > 1
            ? `These ${images.length} images are parts of one decklist. Combine them without duplicating entries.`
            : "Transcribe this decklist.",
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// 2) Whole-deck strategic analysis
// ---------------------------------------------------------------------------

const DeckAnalysisSchema = z.object({
  archetype: z.string().describe("Short archetype label, e.g. 'Go-wide tokens' or 'Voltron'"),
  gameplan: z.string().describe("2-4 sentences: how this deck wants to win and how a typical game unfolds"),
  winConditions: z.array(z.string()),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  mulliganGuide: z.string().describe("What a keepable 7 looks like for this specific deck"),
  earlyTurns: z.string().describe("Priorities and sequencing advice for turns 1-4"),
  keyCards: z.array(z.object({ name: z.string(), why: z.string() })).describe("5-10 most important cards"),
  suggestions: z
    .array(z.object({ action: z.enum(["add", "cut"]), card: z.string(), reason: z.string() }))
    .describe("Up to 8 concrete swaps within the commander's color identity"),
}) satisfies z.ZodType<DeckAnalysisAI>;

export function decklistForPrompt(entries: DeckEntry[]): string {
  return entries
    .map((e) => `${e.quantity} ${e.name}${e.isCommander ? " [COMMANDER]" : ""} | ${e.manaCost ?? ""} | ${e.typeLine}`)
    .join("\n");
}

/** The computed stats the AI sees alongside the decklist (shared by the analysis and the chat). */
export function deckStats(report: DeckReport) {
  return {
    totalCards: report.totalCards,
    lands: report.landCount,
    averageManaValue: Number(report.averageCmc.toFixed(2)),
    curve: report.curve.map((c) => c.permanents + c.spells),
    detectedRoles: Object.fromEntries(report.roles.map((r) => [r.role, r.count])),
    keepableOpeners: `${Math.round(report.openingHand.keepable * 100)}%`,
    estimatedBracket: `${report.bracket.bracket} (${report.bracket.reasons.join("; ")})${report.bracket.unknownCount ? `; ${report.bracket.unknownCount} cards not yet checked for Game Changers, so this is a minimum` : ""}`,
    issues: report.issues.map((i) => i.message),
  };
}

/**
 * Streams the analysis: yields each section as it completes, then `done` with the
 * validated whole. Throws an AiError on any failure; nothing is saved here.
 */
export async function* streamDeckAnalysis(
  entries: DeckEntry[],
  report: DeckReport,
  signal?: AbortSignal,
): AsyncGenerator<AnalysisEvent> {
  const stats = deckStats(report);
  if (!process.env.ANTHROPIC_API_KEY) throw new AiError("AI features are not configured (missing ANTHROPIC_API_KEY).");
  const system =
    "You are an expert Commander (EDH) deck coach helping a player learn to pilot their deck. Be specific to this list: reference actual cards in the deck, explain synergies, and give practical play advice. Assume a casual-to-focused multiplayer table unless the list is clearly cEDH. The heuristic stats provided may miscount roles; trust the decklist over the stats.";
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    {
      type: "text",
      text: `Decklist (quantity name | mana cost | type):\n${decklistForPrompt(entries)}\n\nComputed stats:\n${JSON.stringify(stats, null, 2)}`,
    },
  ];
  assertPromptWithinBudget({ system, content });

  const stream = anthropic().beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: betaZodOutputFormat(DeckAnalysisSchema) },
      system,
      messages: [{ role: "user", content }],
    },
    { signal },
  );
  async function* textChunks() {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") throw new AiError("The AI declined this request.");
    if (final.stop_reason === "max_tokens") throw new AiError("The AI response was cut off. Try again.");
  }
  try {
    yield* assembleAnalysis(textChunks(), DeckAnalysisSchema);
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err instanceof Anthropic.RateLimitError) throw new AiError("The AI service is busy. Try again in a minute.");
    if (err instanceof Anthropic.AuthenticationError) throw new AiError("AI is misconfigured (invalid API key).");
    if (err instanceof Anthropic.APIError) throw new AiError(`AI request failed (${err.status ?? "network"}).`);
    console.error("Deck analysis stream failed", err);
    throw new AiError("The AI returned an unexpected response. Try again.");
  }
}

// ---------------------------------------------------------------------------
// 3) Goldfish coaching: "what should I do this turn?"
// ---------------------------------------------------------------------------

const TurnAdvice = z.object({
  assessment: z.string().describe("One or two sentences on the state of the game"),
  recommendedLine: z.array(z.string()).describe("Ordered steps for this turn, e.g. 'Play Forest', 'Cast Cultivate'"),
  reasoning: z.string(),
  mistakesToAvoid: z.array(z.string()),
});
export type TurnAdvice = z.infer<typeof TurnAdvice>;

function counterText(p: { plusCounters?: number; counters?: number }, suffix = ""): string {
  const parts = [
    p.plusCounters ? `${p.plusCounters} +1/+1 counter${p.plusCounters === 1 ? "" : "s"}` : "",
    p.counters ? `${p.counters} counter${p.counters === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")}${suffix})` : "";
}

export async function adviseTurn(input: {
  entries: DeckEntry[];
  turn: number;
  life: number;
  landsPlayed: number;
  hand: string[];
  battlefield: { name: string; tapped: boolean; plusCounters?: number; counters?: number }[];
  tokens?: {
    name: string;
    typeLine: string;
    power: string | null;
    toughness: string | null;
    count: number;
    tapped: number;
    plusCounters: number;
    counters: number;
  }[];
  graveyard: string[];
  command: { name: string; tax: number }[];
  libraryCount: number;
  phase: "mulligan" | "bottoming" | "playing";
  mulligans: number;
  question?: string;
}): Promise<TurnAdvice> {
  const board = [
    `Phase: ${input.phase === "playing" ? `turn ${input.turn}` : `deciding on opening hand (mulligans so far: ${input.mulligans})`}`,
    `Life: ${input.life}. Lands played this turn: ${input.landsPlayed}. Cards in library: ${input.libraryCount}.`,
    `Hand: ${input.hand.join("; ") || "(empty)"}`,
    `Battlefield: ${input.battlefield.map((p) => `${p.name}${p.tapped ? " (tapped)" : ""}${counterText(p)}`).join("; ") || "(empty)"}`,
    `Tokens: ${(input.tokens ?? []).map((t) => `${t.count}x ${t.name}${t.power && t.toughness ? ` ${t.power}/${t.toughness}` : ""} [${t.typeLine}]${t.tapped ? ` (${t.tapped} tapped)` : ""}${counterText(t, " each")}`).join("; ") || "(none)"}`,
    `Graveyard: ${input.graveyard.join("; ") || "(empty)"}`,
    `Command zone: ${input.command.map((c) => `${c.name} (tax +${c.tax})`).join("; ") || "(empty)"}`,
  ].join("\n");
  return structured({
    schema: TurnAdvice,
    effort: "medium",
    system:
      "You are coaching a player who is goldfishing (playing solo, no opponents' interaction) their Commander deck to learn it. Give the strongest line for developing the board and advancing this deck's gameplan, using exact card names from the hand and battlefield. If they are deciding on a mulligan, say keep or mulligan and why. Be concise.",
    content: [
      {
        type: "text",
        text: `Deck:\n${input.entries.map((e) => `${e.quantity} ${e.name}${e.isCommander ? " [COMMANDER]" : ""}`).join("\n")}\n\nCurrent state:\n${board}${input.question ? `\n\nPlayer's question: ${input.question}` : ""}`,
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// 4) Deck coach chat
// ---------------------------------------------------------------------------

const CHAT_SYSTEM =
  "You are an expert Commander (EDH) deck coach answering a player's follow-up questions about their own deck. Be specific to this list: name actual cards from it, and only suggest additions that fit the commander's color identity. Keep answers short and practical, in plain text without markdown headings. The heuristic stats may miscount roles; trust the decklist over the stats.";
export const CHAT_MAX_TOKENS = 1500;

/**
 * Answers one chat message. The system prompt and the decklist/stats form the stable prefix and carry
 * the cache breakpoint (a prefix under the model's minimum cacheable length, around 4,096 tokens for
 * Opus models, is simply not cached, which small decklists may hit). The history comes after it,
 * trimmed oldest-first so the whole request stays inside the prompt budget. Nothing is saved here.
 */
export async function chatWithCoach(input: {
  entries: DeckEntry[];
  report: DeckReport;
  history: ChatTurn[];
  message: string;
}): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) throw new AiError("AI features are not configured (missing ANTHROPIC_API_KEY).");
  const context = `Decklist (quantity name | mana cost | type):\n${decklistForPrompt(input.entries)}\n\nComputed stats:\n${JSON.stringify(deckStats(input.report), null, 2)}`;
  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: "text", text: CHAT_SYSTEM },
    { type: "text", text: context, cache_control: { type: "ephemeral" } },
  ];
  const room = promptBudget() - CHAT_SYSTEM.length - context.length - input.message.length;
  const history = trimHistory(input.history, Math.max(0, room));
  const messages: Anthropic.Beta.BetaMessageParam[] = [...history, { role: "user", content: input.message }];
  assertPromptWithinBudget({
    system: CHAT_SYSTEM,
    content: [{ type: "text", text: context }, ...messages.map((m) => ({ type: "text", text: m.content as string }))],
  });
  try {
    const response = await anthropic().beta.messages.create({
      model: MODEL,
      max_tokens: CHAT_MAX_TOKENS,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system,
      messages,
    });
    if (response.stop_reason === "refusal") throw new AiError("The AI declined this request.");
    const text = response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
    if (!text) throw new AiError("The AI returned an unexpected response. Try again.");
    return text;
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err instanceof Anthropic.RateLimitError) throw new AiError("The AI service is busy. Try again in a minute.");
    if (err instanceof Anthropic.AuthenticationError) throw new AiError("AI is misconfigured (invalid API key).");
    if (err instanceof Anthropic.APIError) throw new AiError(`AI request failed (${err.status ?? "network"}).`);
    throw err;
  }
}
