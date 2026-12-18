import type { DeckAnalysisAI } from "@/db/schema";

/**
 * Returns the top-level fields of a partially received JSON object whose values
 * are complete, in the order they appear. A string, array or object value counts
 * once its closing quote or bracket has arrived; the field being written is left out.
 * Numbers, booleans and null aren't tracked (the analysis has none).
 */
export function completeFields(text: string): [string, unknown][] {
  const out: [string, unknown][] = [];
  const start = text.indexOf("{");
  if (start < 0) return out;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let key: string | null = null;
  let tokenStart = -1; // start of the current string, or of the current top-level value
  let valueStart = -1;

  const finishValue = (end: number) => {
    if (key !== null && valueStart >= 0) {
      try {
        out.push([key, JSON.parse(text.slice(valueStart, end + 1))]);
      } catch {
        // Malformed; the final validation reports it.
      }
    }
    key = null;
    valueStart = -1;
  };

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') {
        inString = false;
        if (depth === 1) {
          if (key === null) {
            try {
              key = JSON.parse(text.slice(tokenStart, i + 1)) as string;
            } catch {
              return out;
            }
          } else {
            valueStart = tokenStart;
            finishValue(i);
          }
        }
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      tokenStart = i;
    } else if (ch === "{" || ch === "[") {
      depth++;
      if (depth === 2 && key !== null) valueStart = i;
    } else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 1) finishValue(i);
      if (depth === 0) break;
    }
  }
  return out;
}

export type AnalysisEvent =
  | { type: "section"; key: string; value: unknown }
  | { type: "done"; analysis: DeckAnalysisAI }
  | { type: "error"; message: string };

type Validator = { safeParse: (v: unknown) => { success: true; data: DeckAnalysisAI } | { success: false } };

/**
 * Turns streamed JSON text into section events, each emitted once as it completes,
 * then a final `done` event only if the whole output validates.
 * Throws if the finished text isn't valid.
 */
export async function* assembleAnalysis(
  chunks: AsyncIterable<string>,
  schema: Validator,
): AsyncGenerator<AnalysisEvent> {
  let text = "";
  let sent = 0;
  for await (const chunk of chunks) {
    text += chunk;
    const fields = completeFields(text);
    for (; sent < fields.length; sent++) {
      yield { type: "section", key: fields[sent][0], value: fields[sent][1] };
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("The AI output was not valid JSON.");
  }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new Error("The AI output did not match the expected shape.");
  yield { type: "done", analysis: result.data };
}

/**
 * Wraps analysis events as newline-delimited JSON. The `save` callback runs only
 * when the final `done` event arrives, before it is sent. Any failure, including a
 * failed save, becomes one `error` event with the message from `toMessage`.
 */
export function analysisNdjson(
  events: AsyncIterable<AnalysisEvent>,
  save: (analysis: DeckAnalysisAI) => Promise<void>,
  toMessage: (err: unknown) => string,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const line = (e: AnalysisEvent) => encoder.encode(`${JSON.stringify(e)}\n`);
  let cancelled = false;
  return new ReadableStream({
    async start(controller) {
      const send = (e: AnalysisEvent) => {
        if (!cancelled) controller.enqueue(line(e));
      };
      try {
        for await (const event of events) {
          if (cancelled) break;
          if (event.type === "done") await save(event.analysis);
          send(event);
        }
      } catch (err) {
        const message = toMessage(err);
        try {
          send({ type: "error", message });
        } catch {
          // The client went away.
        }
      }
      try {
        if (!cancelled) controller.close();
      } catch {
        // Already closed.
      }
    },
    cancel() {
      cancelled = true;
    },
  });
}

/** Parses one NDJSON line; returns null for anything unrecognised. */
export function parseAnalysisEvent(raw: string): AnalysisEvent | null {
  try {
    const e = JSON.parse(raw) as AnalysisEvent;
    if (e?.type === "section" && typeof e.key === "string") return e;
    if (e?.type === "done" && e.analysis) return e;
    if (e?.type === "error" && typeof e.message === "string") return e;
  } catch {
    // fall through
  }
  return null;
}
