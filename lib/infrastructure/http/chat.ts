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

/**
 * Read a response body as JSON without letting a non-JSON payload (an HTML
 * error page from a gateway timeout, proxy interstitial, or a crashed route)
 * surface as a raw `Unexpected token '<'` SyntaxError in the chat UI.
 */
async function readJsonSafe<T>(response: Response): Promise<T | null> {
  const text = await response.text().catch(() => "");
  if (!text) return null;
  const looksJson =
    (response.headers.get("content-type") || "").includes("json") ||
    /^\s*[[{]/.test(text);
  if (!looksJson) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function fetchServerKeyStatus() {
  try {
    const response = await fetch("/api/chat");
    const data = await readJsonSafe<{ hasServerKey?: boolean }>(response);
    return Boolean(data?.hasServerKey);
  } catch {
    return false;
  }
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
    const data = await readJsonSafe<ChatResponseBody>(response);
    if (!response.ok) {
      throw new Error(
        data?.error ||
          (response.status >= 500
            ? "The shop hiccuped on that one. Try again in a moment."
            : "Could not shop that just now.")
      );
    }
    if (!data) {
      throw new Error("The shop sent back something I couldn’t read. Try again?");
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
