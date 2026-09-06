/**
 * Orchestration for the conversational requirement-collection flow.
 *
 * start   → detect category, heuristic-extract, create session, run one turn
 * answer  → merge answer (or detect a whole new product / a correction), run a turn
 * patch   → replace specific preferences, run a turn
 * search  → hand the collected queries to the catalog (see ./search)
 */

import type {
  ProductConversationResult,
  ProductSearchSession,
} from "@/lib/domain/product-conversation/types";
import { SEARCH_NOW } from "@/lib/domain/product-conversation/types";
import { sanitizeUtterance } from "@/lib/domain/sanitize";
import { detectCategory, isDifferentProductQuery } from "@/lib/domain/product-conversation/detect-category";
import { currencyForCountry, extractAttributes } from "@/lib/domain/product-conversation/extract";
import {
  applyConversationResult,
  createSession,
  editPreferences,
  mergeAnswer,
  resetForNewQuery,
} from "@/lib/domain/product-conversation/session";
import { buildSearchQueries } from "@/lib/domain/product-conversation/search-queries";
import { runConversationTurn } from "@/lib/application/product-conversation/llm";
import { loadSession, saveSession } from "@/lib/application/product-conversation/session-store";

export type TurnResponse = {
  session: ProductSearchSession;
  result: ProductConversationResult;
  usedLlm: boolean;
  correction?: boolean;
  resetFromNewProduct?: boolean;
};

function normalizedNameFrom(query: string, category: string | null, productNoun: string | null): string {
  if (productNoun && category && productNoun !== category) return `${productNoun}`;
  return productNoun || category || query;
}

async function advance(session: ProductSearchSession, apiKey?: string): Promise<{
  session: ProductSearchSession;
  result: ProductConversationResult;
  usedLlm: boolean;
}> {
  const { result, usedLlm } = await runConversationTurn({ session, apiKey });
  const next = applyConversationResult(session, result);
  await saveSession(next);
  return { session: next, result, usedLlm };
}

export async function startConversation(input: {
  query: string;
  country?: string;
  currency?: string;
  location?: string | null;
  apiKey?: string;
}): Promise<TurnResponse> {
  const query = sanitizeUtterance(input.query).slice(0, 400);
  const country = (input.country || "IN").toUpperCase();
  const currency = input.currency || currencyForCountry(country);
  const detection = detectCategory(query);
  const attributes = extractAttributes(query, detection.category, currency);

  const session = createSession({
    query,
    country,
    currency,
    location: input.location ?? null,
    category: detection.category,
    normalizedProductName: normalizedNameFrom(query, detection.category, detection.productNoun),
    attributes,
  });

  const advanced = await advance(session, input.apiKey);
  return { ...advanced };
}

export async function answerConversation(input: {
  sessionId: string;
  attribute: string;
  value: unknown;
  apiKey?: string;
}): Promise<TurnResponse | { notFound: true }> {
  const existing = await loadSession(input.sessionId);
  if (!existing) return { notFound: true };

  // "Search now" — skip the rest of the interview.
  if (input.value === SEARCH_NOW || input.attribute === "searchNow") {
    const ready: ProductSearchSession = {
      ...existing,
      readyToSearch: true,
      searchQueries:
        existing.searchQueries.length > 0 ? existing.searchQueries : buildSearchQueries(existing),
      updatedAt: new Date().toISOString(),
    };
    await saveSession(ready);
    return {
      session: ready,
      usedLlm: false,
      result: {
        category: ready.category ?? "",
        normalizedProductName: ready.normalizedProductName ?? ready.originalQuery,
        extractedAttributes: ready.attributes,
        missingRequiredAttributes: [],
        nextQuestion: null,
        readyToSearch: true,
        searchQueries: ready.searchQueries,
      },
    };
  }

  // A free-text answer that actually names a different product resets the session.
  if (
    typeof input.value === "string" &&
    isDifferentProductQuery(input.value, existing.category, existing.normalizedProductName)
  ) {
    const detection = detectCategory(input.value);
    const attributes = extractAttributes(input.value, detection.category, existing.currency);
    const reset = resetForNewQuery(existing, {
      query: input.value,
      category: detection.category,
      normalizedProductName: normalizedNameFrom(input.value, detection.category, detection.productNoun),
      attributes,
    });
    const advanced = await advance(reset, input.apiKey);
    return { ...advanced, resetFromNewProduct: true };
  }

  const { session: merged, correction } = mergeAnswer(existing, input.attribute, input.value);
  const advanced = await advance(merged, input.apiKey);
  return { ...advanced, correction };
}

export async function patchPreferences(input: {
  sessionId: string;
  attributes: Record<string, unknown>;
  apiKey?: string;
}): Promise<TurnResponse | { notFound: true }> {
  const existing = await loadSession(input.sessionId);
  if (!existing) return { notFound: true };
  const edited = editPreferences(existing, input.attributes);
  const advanced = await advance(edited, input.apiKey);
  return { ...advanced };
}
