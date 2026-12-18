import "server-only";

import { and, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { chatMessage, deck } from "@/db/schema";

import { MAX_CHAT_MESSAGE_CHARS, MAX_STORED_CHAT_MESSAGES } from "./chat-limits";
import { UserError } from "./errors";

export { MAX_CHAT_MESSAGE_CHARS, MAX_STORED_CHAT_MESSAGES };

export const ChatInputSchema = z.object({
  deckId: z.string().min(1).max(100),
  message: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARS),
});

export type ChatTurn = { role: "user" | "assistant"; content: string };

/**
 * The newest messages that fit in `maxChars`, oldest dropped first. The result always
 * starts with a user message, as the API requires, so a dangling reply is dropped too.
 */
export function trimHistory(history: ChatTurn[], maxChars: number): ChatTurn[] {
  let used = 0;
  let start = history.length;
  while (start > 0 && used + history[start - 1].content.length <= maxChars) {
    used += history[start - 1].content.length;
    start--;
  }
  while (start < history.length && history[start].role !== "user") start++;
  return history.slice(start);
}

/** The deck's saved conversation, oldest first. */
export async function listChat(userId: string, deckId: string) {
  const rows = await db
    .select({ id: chatMessage.id, role: chatMessage.role, content: chatMessage.content })
    .from(chatMessage)
    .where(and(eq(chatMessage.deckId, deckId), eq(chatMessage.userId, userId)))
    .orderBy(desc(chatMessage.seq))
    .limit(MAX_STORED_CHAT_MESSAGES);
  return rows.reverse();
}

/** Saves one exchange for a deck the user owns, then drops the oldest messages beyond the cap. */
export async function saveChatExchange(userId: string, deckId: string, question: string, answer: string) {
  await db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: deck.id })
      .from(deck)
      .where(and(eq(deck.id, deckId), eq(deck.userId, userId)))
      .for("update");
    if (!owned) throw new UserError("Deck not found.");
    await tx.insert(chatMessage).values([
      { userId, deckId, role: "user", content: question },
      { userId, deckId, role: "assistant", content: answer },
    ]);
    const [oldestKept] = await tx
      .select({ seq: chatMessage.seq })
      .from(chatMessage)
      .where(and(eq(chatMessage.deckId, deckId), eq(chatMessage.userId, userId)))
      .orderBy(desc(chatMessage.seq))
      .limit(1)
      .offset(MAX_STORED_CHAT_MESSAGES - 1);
    if (oldestKept) {
      await tx
        .delete(chatMessage)
        .where(
          and(eq(chatMessage.deckId, deckId), eq(chatMessage.userId, userId), lt(chatMessage.seq, oldestKept.seq)),
        );
    }
  });
}

export async function clearChat(userId: string, deckId: string) {
  await db.delete(chatMessage).where(and(eq(chatMessage.deckId, deckId), eq(chatMessage.userId, userId)));
}
