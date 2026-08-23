"use client";

import { useState } from "react";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import type { ChatMessage } from "@/components/chat/types";
import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";

let nextId = 0;
function id() {
  nextId += 1;
  return `msg-${nextId}`;
}

export function ChatShell() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);

  async function handleSend(utterance: string) {
    const loadingId = id();
    setPending(true);
    setMessages((current) => [
      ...current,
      { id: id(), role: "user", text: utterance },
      { id: loadingId, role: "loading" },
    ]);

    try {
      const response = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ utterance }),
      });
      const data = (await response.json()) as {
        constraints?: ConstraintSet;
        candidates?: Candidate[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Discover request failed.");
      }

      setMessages((current) =>
        current.map((message) =>
          message.id === loadingId
            ? {
                id: loadingId,
                role: "assistant",
                constraints: data.constraints,
                candidates: data.candidates ?? [],
              }
            : message
        )
      );
    } catch (error) {
      setMessages((current) =>
        current.map((message) =>
          message.id === loadingId
            ? {
                id: loadingId,
                role: "assistant",
                error:
                  error instanceof Error
                    ? error.message
                    : "Could not reach the discovery API.",
              }
            : message
        )
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <ChatMessageList messages={messages} onSuggest={handleSend} />
      <div className="mt-4 pb-[env(safe-area-inset-bottom)]">
        <ChatInput onSend={handleSend} disabled={pending} />
      </div>
    </>
  );
}
