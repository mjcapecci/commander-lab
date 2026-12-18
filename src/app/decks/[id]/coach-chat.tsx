"use client";

import { useState, useTransition } from "react";

import { AiUsageNote, refreshAiUsage } from "@/components/ai-usage-note";
import { MAX_CHAT_MESSAGE_CHARS } from "@/lib/chat-limits";

import { clearChatAction, sendChatMessageAction } from "../actions";

type Message = { id: string; role: "user" | "assistant"; content: string };

/** Owner-only chat about the deck. Message text is rendered as plain text, never HTML. */
export function CoachChat({
  deckId,
  initialMessages,
  canChat,
}: {
  deckId: string;
  initialMessages: Message[];
  canChat: boolean;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = () => {
    const message = draft.trim();
    if (!message || pending) return;
    setError(null);
    start(async () => {
      const result = await sendChatMessageAction({ deckId, message });
      refreshAiUsage();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessages((m) => [
        ...m,
        { id: `u${m.length}-${Date.now()}`, role: "user", content: message },
        { id: `a${m.length}-${Date.now()}`, role: "assistant", content: result.data },
      ]);
      setDraft("");
    });
  };

  const clear = () => {
    if (!confirm("Clear this deck's chat history? This can't be undone.")) return;
    start(async () => {
      const result = await clearChatAction({ deckId });
      if (result.ok) {
        setMessages([]);
        setError(null);
      } else setError(result.error);
    });
  };

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="title-section">Ask the coach</h2>
          <p className="text-xs text-muted">Follow-up questions about this deck, like what to cut for a board wipe.</p>
        </div>
        {messages.length > 0 && (
          <button className="btn btn-sm text-danger" disabled={pending} onClick={clear}>
            Clear history
          </button>
        )}
      </div>
      {/* The log exists before the first reply so new replies are announced. */}
      <ul
        role="log"
        aria-live="polite"
        aria-label="Conversation with the coach"
        tabIndex={messages.length > 0 ? 0 : undefined}
        className={`${messages.length > 0 ? "mt-4" : ""} max-h-96 space-y-3 overflow-y-auto text-sm`}
      >
          {messages.map((m) => (
            <li key={m.id} className={m.role === "user" ? "text-right" : ""}>
              <span className="sr-only">{m.role === "user" ? "You: " : "Coach: "}</span>
              <span
                className={`inline-block max-w-[90%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-left ${m.role === "user" ? "bg-surface-2" : "border border-border"}`}
              >
                {m.content}
              </span>
            </li>
          ))}
      </ul>
      <form
        className="mt-4 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          className="input w-full"
          rows={2}
          maxLength={MAX_CHAT_MESSAGE_CHARS}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about this deck"
          aria-label="Message to the coach"
          aria-invalid={!!error}
          aria-describedby={error ? "chat-error" : undefined}
          disabled={!canChat}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AiUsageNote className="text-xs text-muted" />
          <button className="btn btn-primary" disabled={pending || !canChat || !draft.trim()}>
            {pending ? "Thinking…" : "Send"}
          </button>
        </div>
      </form>
      {!canChat && <p className="mt-2 text-sm text-muted">Mark your commander first so the coach knows the deck.</p>}
      {error && <p id="chat-error" className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </section>
  );
}
