import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import type { TurnSignals } from "@/lib/domain/chat/signals";
import { openaiHeaders } from "@/lib/infrastructure/llm/keys";

export type ChatRequestBody = {
  utterance: string;
  personalityId: string;
  previous?: ConstraintSet;
  history: { role: string; text: string }[];
  memory?: DiscoverMemory;
};

export type ChatResponseBody = {
  constraints?: ConstraintSet;
  candidates?: Candidate[];
  reply?: string;
  followUps?: string[];
  error?: string;
  personalityId?: string;
  usedAI?: boolean;
  needsKey?: boolean;
  signals?: TurnSignals;
};

export async function fetchServerKeyStatus() {
  const response = await fetch("/api/chat");
  const data = (await response.json()) as { hasServerKey?: boolean };
  return Boolean(data.hasServerKey);
}

export async function postChat(body: ChatRequestBody): Promise<ChatResponseBody> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: openaiHeaders(),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await response.json()) as ChatResponseBody;
    if (!response.ok) {
      throw new Error(data.error || "Could not shop that just now.");
    }
    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("That took too long. Send it again?");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
