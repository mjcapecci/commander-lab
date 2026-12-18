import "server-only";

import { chatWithCoach, consumeAiQuota } from "./ai";
import { analyzeDeck } from "./analysis";
import { ChatInputSchema, listChat, saveChatExchange } from "./chat";
import { getDeck } from "./decks";
import { aiBlockedUntilVerified } from "./email";
import { UserError } from "./errors";

/**
 * One chat message: verified email, deck ownership, quota (once), the AI call, then save both
 * sides of the exchange. Nothing is saved when the AI fails.
 */
export async function sendCoachMessage(user: { id: string; emailVerified: boolean }, input: unknown) {
  const parsed = ChatInputSchema.safeParse(input);
  if (!parsed.success) throw new UserError("Write a message of up to 2,000 characters.");
  if (aiBlockedUntilVerified(user.emailVerified)) throw new UserError("Verify your email to use AI features.");
  const deck = await getDeck(user.id, parsed.data.deckId);
  if (!deck) throw new UserError("Deck not found.");
  await consumeAiQuota(user.id);
  const history = await listChat(user.id, deck.id);
  const reply = await chatWithCoach({
    entries: deck.entries,
    report: analyzeDeck(deck.entries),
    history,
    message: parsed.data.message,
  });
  await saveChatExchange(user.id, deck.id, parsed.data.message, reply);
  return reply;
}
