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
  refineSession,
  resetForNewQuery,
} from "@/lib/domain/product-conversation/session";
import { buildSearchQueries } from "@/lib/domain/product-conversation/search-queries";
import {
  extractDomainMention,
  extractMerchant,
  extractNamedStore,
} from "@/lib/domain/taxonomy";
import { extractProductNoun } from "@/lib/domain/shopping/search-query";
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

  // "women" / "for men" / "kids" answered to the generic "what product?" question
  // is an audience, not the product. Store it as targetUser and let the interview
  // continue (or search) — don't let "women" become the product name.
  const audience =
    typeof input.value === "string" ? audienceFromAnswer(input.value) : null;
  if (
    audience &&
    (input.attribute === "productType" ||
      input.attribute === "productKind" ||
      input.attribute === "normalizedProductName")
  ) {
    const { session: withAudience } = mergeAnswer(existing, "targetUser", audience);
    const cleared: ProductSearchSession = {
      ...withAudience,
      // let the schema-less interview re-ask for the actual product noun
      askedAttributes: withAudience.askedAttributes.filter((a) => a !== input.attribute),
      updatedAt: new Date().toISOString(),
    };
    const advanced = await advance(cleared, input.apiKey);
    return { ...advanced };
  }

  const { session: merged, correction } = mergeAnswer(existing, input.attribute, input.value);
  const advanced = await advance(merged, input.apiKey);
  return { ...advanced, correction };
}

/** Normalise a bare audience answer, or null when the text isn't purely an audience. */
function audienceFromAnswer(value: string): "men" | "women" | "kids" | "unisex" | null {
  const t = value.trim().toLowerCase().replace(/^for\s+|^my\s+/i, "");
  if (/^(women|woman|ladies|lady|girls?|female|womens?)$/.test(t)) return "women";
  if (/^(men|man|gents?|guys?|boys?|male|mens?)$/.test(t)) return "men";
  if (/^(kids?|children|child|toddlers?)$/.test(t)) return "kids";
  if (/^unisex$/.test(t)) return "unisex";
  return null;
}

/**
 * Refine an existing session from one free-text line (typed after results, or via
 * "add preference"). Names a clearly different product -> full reset + a fresh
 * turn; otherwise merge what we can parse, keep the rest as keywords, and go
 * straight back to ready-to-search without re-running the interview.
 */
export async function refineConversation(input: {
  sessionId: string;
  text: string;
  apiKey?: string;
}): Promise<TurnResponse | { notFound: true }> {
  const existing = await loadSession(input.sessionId);
  if (!existing) return { notFound: true };

  const text = sanitizeUtterance(input.text).slice(0, 160).trim();
  if (!text) {
    return {
      session: existing,
      usedLlm: false,
      result: {
        category: existing.category ?? "",
        normalizedProductName: existing.normalizedProductName ?? existing.originalQuery,
        extractedAttributes: existing.attributes,
        missingRequiredAttributes: [],
        nextQuestion: null,
        readyToSearch: existing.readyToSearch,
        searchQueries: existing.searchQueries,
      },
    };
  }

  // A genuinely different product -> reset and run a fresh turn (same as `answer`).
  if (isDifferentProductQuery(text, existing.category, existing.normalizedProductName)) {
    const detection = detectCategory(text);
    const attributes = extractAttributes(text, detection.category, existing.currency);
    const reset = resetForNewQuery(existing, {
      query: text,
      category: detection.category,
      normalizedProductName: normalizedNameFrom(text, detection.category, detection.productNoun),
      attributes,
    });
    const advanced = await advance(reset, input.apiKey);
    return { ...advanced, resetFromNewProduct: true };
  }

  const parsed = parseRefinementText(text);

  // Base session: if the shopper swapped the product ("kurta not saree"), drop the
  // old product name + its category-specific answers but keep locale, budget and
  // any store they named; otherwise refine in place.
  let base = existing;
  const currentNoun = (existing.normalizedProductName ?? existing.category ?? "").toLowerCase();
  const nounChanged =
    parsed.productNoun &&
    !currentNoun.includes(parsed.productNoun) &&
    parsed.productNoun !== existing.category;
  if (nounChanged) {
    const detection = detectCategory(parsed.productNoun!);
    // If the noun maps back to the same interview bucket (kurta -> "saree"),
    // drop the category so query-building leads with the actual noun.
    const category = detection.category === existing.category ? null : detection.category;
    const keptBudget =
      existing.attributes.budget !== undefined ? { budget: existing.attributes.budget } : {};
    base = resetForNewQuery(existing, {
      query: parsed.productNoun!,
      category,
      normalizedProductName: parsed.productNoun!,
      attributes: keptBudget,
    });
  }

  const store = parsed.store ?? extractStoreFrom(existing);
  const attributes = extractAttributes(parsed.descriptors, base.category, base.currency);
  // Only genuinely additive words become keywords — never the store phrase, the
  // swapped-in noun, or "not X" (that goes in as a `-X` search exclusion).
  const keywordText = [
    parsed.descriptors,
    ...parsed.excluded.map((term) => `-${term}`),
  ]
    .filter(Boolean)
    .join(" ")
    .trim();

  let refined = refineSession(base, { text: keywordText, attributes });
  if (store) {
    refined = {
      ...refined,
      attributes: { ...refined.attributes, store },
      searchQueries: buildSearchQueries({
        ...refined,
        attributes: { ...refined.attributes, store },
      }),
    };
  }
  await saveSession(refined);

  return {
    session: refined,
    usedLlm: false,
    result: {
      category: refined.category ?? "",
      normalizedProductName: refined.normalizedProductName ?? refined.originalQuery,
      extractedAttributes: refined.attributes,
      missingRequiredAttributes: [],
      nextQuestion: null,
      readyToSearch: true,
      searchQueries: refined.searchQueries,
    },
  };
}

type ParsedRefinement = {
  store?: string;
  productNoun?: string;
  excluded: string[];
  descriptors: string;
};

/** Pull structure out of one free-text refinement line before it becomes keywords. */
export function parseRefinementText(text: string): ParsedRefinement {
  let rest = ` ${text} `;

  // 1. A store: a known merchant, "from <Name> store", or a bare domain.
  const store = extractMerchant(text) ?? extractNamedStore(text) ?? extractDomainMention(text);
  if (store) {
    const escaped = store.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    rest = rest.replace(
      new RegExp(`\\b(?:from|on|at|via)\\s+(?:the\\s+)?${escaped}(?:'s)?(?:\\s+(?:store|shop|site|website|boutique))?\\b`, "i"),
      " "
    );
    rest = rest.replace(new RegExp(`\\b${escaped}\\b`, "ig"), " ");
  }

  // 2. Negations -> exclusion terms ("not saree", "no polyester", "without lining").
  const excluded: string[] = [];
  rest = rest.replace(
    /\b(?:not|no|without|excluding|except|minus|avoid)\s+(?:a\s+|an\s+|the\s+)?([a-z][a-z-]{2,20})\b/gi,
    (_m, term: string) => {
      excluded.push(term.toLowerCase());
      return " ";
    }
  );

  // 3. A product noun the shopper switched to.
  const productNoun = extractProductNoun(rest.trim());

  // 4. Whatever is left, minus the noun word, is an additive descriptor.
  let descriptors = rest;
  if (productNoun) {
    descriptors = descriptors.replace(new RegExp(`\\b${productNoun}s?\\b`, "ig"), " ");
  }
  descriptors = descriptors.replace(/\s+/g, " ").trim();

  return { store, productNoun: productNoun ?? undefined, excluded, descriptors };
}

function extractStoreFrom(session: ProductSearchSession): string | undefined {
  const raw = session.attributes.store ?? session.attributes.retailer;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  return (
    extractMerchant(session.originalQuery) ??
    extractNamedStore(session.originalQuery) ??
    extractDomainMention(session.originalQuery)
  );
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
