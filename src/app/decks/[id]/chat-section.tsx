import { listChat } from "@/lib/chat";

import { CoachChat } from "./coach-chat";

/** Loads the saved conversation. Owner page only; never rendered on shared pages. */
export async function Chat({ userId, deckId, canChat }: { userId: string; deckId: string; canChat: boolean }) {
  const messages = await listChat(userId, deckId);
  return <CoachChat deckId={deckId} initialMessages={messages} canChat={canChat} />;
}
