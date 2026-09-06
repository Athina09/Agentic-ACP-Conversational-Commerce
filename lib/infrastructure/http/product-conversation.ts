/**
 * Browser client for the /api/product-conversation endpoints. Server holds the
 * LLM + search API keys; this only forwards the optional user-pasted key header
 * like the rest of the app (`openaiHeaders`).
 */

import { openaiHeaders } from "@/lib/infrastructure/llm/keys";
import type {
  AttributeQuestion,
  ProductSearchOutcome,
} from "@/lib/domain/product-conversation/types";

export type ConversationTurn = {
  sessionId: string;
  category: string | null;
  normalizedProductName: string | null;
  attributes: Record<string, unknown>;
  askedAttributes: string[];
  skippedAttributes: string[];
  questionCount: number;
  preferenceSummary: string;
  result: {
    category: string;
    normalizedProductName: string;
    extractedAttributes: Record<string, unknown>;
    missingRequiredAttributes: string[];
    missingRequiredLabels: string[];
    nextQuestion: AttributeQuestion | null;
    readyToSearch: boolean;
    searchQueries: string[];
  };
  usedLlm: boolean;
  correction: boolean;
  resetFromNewProduct: boolean;
};

export type ConversationSearchResponse = ProductSearchOutcome & {
  sessionId: string;
  category: string | null;
  normalizedProductName: string | null;
  preferenceSummary: string;
  attributes: Record<string, unknown>;
};

async function readJsonSafe<T>(response: Response): Promise<T | null> {
  const text = await response.text().catch(() => "");
  if (!text) return null;
  const looksJson =
    (response.headers.get("content-type") || "").includes("json") || /^\s*[[{]/.test(text);
  if (!looksJson) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function request<T>(url: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const response = await fetch(url, { ...init, headers: openaiHeaders(), signal: controller.signal });
    const data = await readJsonSafe<T & { error?: string }>(response);
    if (!response.ok) {
      throw new Error(
        data?.error ||
          (response.status === 404
            ? "This search session has expired. Start over."
            : response.status >= 500
              ? "The shop hiccuped. Try again in a moment."
              : "Could not process that just now.")
      );
    }
    if (!data) throw new Error("The shop sent back something unreadable. Try again?");
    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("That took too long. Try again?");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function startConversationRequest(
  body: { query: string; country?: string; currency?: string; location?: string },
  signal?: AbortSignal
) {
  return request<ConversationTurn>(
    "/api/product-conversation/start",
    { method: "POST", body: JSON.stringify(body) },
    20_000,
    signal
  );
}

export function answerConversationRequest(
  sessionId: string,
  body: { attribute: string; value: unknown },
  signal?: AbortSignal
) {
  return request<ConversationTurn>(
    `/api/product-conversation/${encodeURIComponent(sessionId)}/answer`,
    { method: "POST", body: JSON.stringify(body) },
    20_000,
    signal
  );
}

export function patchPreferencesRequest(
  sessionId: string,
  attributes: Record<string, unknown>,
  signal?: AbortSignal
) {
  return request<ConversationTurn>(
    `/api/product-conversation/${encodeURIComponent(sessionId)}/preferences`,
    { method: "PATCH", body: JSON.stringify({ attributes }) },
    20_000,
    signal
  );
}

export function refineConversationRequest(
  sessionId: string,
  body: { text: string },
  signal?: AbortSignal
) {
  return request<ConversationTurn>(
    `/api/product-conversation/${encodeURIComponent(sessionId)}/refine`,
    { method: "POST", body: JSON.stringify(body) },
    20_000,
    signal
  );
}

export function searchConversationRequest(sessionId: string, signal?: AbortSignal) {
  return request<ConversationSearchResponse>(
    `/api/product-conversation/${encodeURIComponent(sessionId)}/search`,
    { method: "POST", body: "{}" },
    30_000,
    signal
  );
}

export function deleteConversationRequest(sessionId: string) {
  return request<{ ok: true }>(
    `/api/product-conversation/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" },
    8_000
  ).catch(() => ({ ok: true as const }));
}
