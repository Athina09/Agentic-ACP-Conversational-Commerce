/**
 * Pure helpers over `ProductSearchSession`. No I/O — the engine owns persistence.
 *
 * Rules enforced here:
 *  - new answers merge into `attributes`; a value for an attribute that already
 *    has one is treated as a correction (overwrite, keep everything else);
 *  - the same attribute is never asked twice (`askedAttributes`);
 *  - "no preference" records the attribute in `skippedAttributes` and never asks
 *    again;
 *  - starting a clearly different product resets collected state.
 */

import { randomUUID } from "crypto";
import type {
  AttributeQuestion,
  BudgetValue,
  ProductConversationResult,
  ProductSearchSession,
} from "@/lib/domain/product-conversation/types";
import { NO_PREFERENCE } from "@/lib/domain/product-conversation/types";
import {
  MAX_QUESTIONS,
  MAX_QUESTIONS_HARD,
  getCategorySchema,
} from "@/lib/domain/product-conversation/category-schemas";
import { parseBudgetText, parseBudgetChoice } from "@/lib/domain/product-conversation/extract";
import { buildSearchQueries } from "@/lib/domain/product-conversation/search-queries";

export function newSessionId(): string {
  return `pcs_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

export function createSession(input: {
  query: string;
  country: string;
  currency: string;
  location?: string | null;
  category: string | null;
  normalizedProductName: string | null;
  attributes?: Record<string, unknown>;
}): ProductSearchSession {
  const now = new Date().toISOString();
  return {
    sessionId: newSessionId(),
    originalQuery: input.query,
    country: input.country,
    currency: input.currency,
    location: input.location ?? null,
    category: input.category,
    normalizedProductName: input.normalizedProductName,
    attributes: { ...(input.attributes ?? {}) },
    askedAttributes: [],
    skippedAttributes: [],
    questionCount: 0,
    readyToSearch: false,
    searchQueries: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Reset collected state for a brand-new product while keeping identity + locale. */
export function resetForNewQuery(
  session: ProductSearchSession,
  input: { query: string; category: string | null; normalizedProductName: string | null; attributes?: Record<string, unknown> }
): ProductSearchSession {
  return {
    ...session,
    originalQuery: input.query,
    category: input.category,
    normalizedProductName: input.normalizedProductName,
    attributes: { ...(input.attributes ?? {}) },
    askedAttributes: [],
    skippedAttributes: [],
    questionCount: 0,
    readyToSearch: false,
    searchQueries: [],
    broadenSearch: false,
    updatedAt: new Date().toISOString(),
  };
}

function coerceValue(attribute: string, value: unknown, currency: string): unknown {
  if (attribute === "budget") {
    if (value && typeof value === "object") {
      const v = value as Partial<BudgetValue>;
      if (typeof v.max === "number" || typeof v.min === "number") {
        return {
          min: typeof v.min === "number" ? v.min : 0,
          max: typeof v.max === "number" ? v.max : Number.MAX_SAFE_INTEGER,
          currency: v.currency ?? currency,
        } satisfies BudgetValue;
      }
    }
    if (typeof value === "string") {
      // A tapped chip ("1500-3000", "5000-").
      const chip = parseBudgetChoice(value, currency);
      if (chip) return chip;
      // A typed answer ("₹1,000 - ₹3,000", "under 3000", "around 5k"): parse it
      // the same way the opening query is parsed. Without this it falls through
      // to the raw-string return below and every downstream budget.max / .min
      // check silently no-ops, so the results ignore the stated budget.
      const typed = parseBudgetText(value, currency);
      if (typed) return typed;
    }
  }
  if (typeof value === "string") return value.trim();
  return value;
}

export type MergeAnswerResult = {
  session: ProductSearchSession;
  correction: boolean;
};

/**
 * Merge one answer. `value === NO_PREFERENCE` skips the attribute. A value for an
 * attribute that already holds a (different) value is a correction.
 */
export function mergeAnswer(
  session: ProductSearchSession,
  attribute: string,
  value: unknown
): MergeAnswerResult {
  const attr = attribute.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
  const asked = session.askedAttributes.includes(attr);
  const had = session.attributes[attr];
  // First time this attribute is resolved (answered or skipped) -> it counted as a question.
  const firstResolution = had === undefined && !session.skippedAttributes.includes(attr);
  const next: ProductSearchSession = {
    ...session,
    attributes: { ...session.attributes },
    askedAttributes: asked ? session.askedAttributes : [...session.askedAttributes, attr],
    skippedAttributes: session.skippedAttributes.filter((a) => a !== attr),
    questionCount: session.questionCount + (firstResolution ? 1 : 0),
    updatedAt: new Date().toISOString(),
  };

  if (value === NO_PREFERENCE || value === "" || value == null) {
    delete next.attributes[attr];
    next.skippedAttributes = [...next.skippedAttributes, attr];
    return { session: next, correction: false };
  }

  const coerced = coerceValue(attr, value, session.currency);
  const correction = had !== undefined && JSON.stringify(had) !== JSON.stringify(coerced);
  next.attributes[attr] = coerced;
  return { session: next, correction };
}

/** Directly set / replace attributes (PATCH /preferences). Clears skip flags for touched keys. */
export function editPreferences(
  session: ProductSearchSession,
  patch: Record<string, unknown>
): ProductSearchSession {
  const next: ProductSearchSession = {
    ...session,
    attributes: { ...session.attributes },
    skippedAttributes: [...session.skippedAttributes],
    readyToSearch: false,
    searchQueries: [],
    updatedAt: new Date().toISOString(),
  };
  for (const [rawKey, value] of Object.entries(patch)) {
    const key = rawKey.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
    if (!key) continue;
    if (value === NO_PREFERENCE) {
      delete next.attributes[key];
      if (!next.skippedAttributes.includes(key)) next.skippedAttributes.push(key);
      continue;
    }
    if (value === null || value === "") {
      delete next.attributes[key];
      next.skippedAttributes = next.skippedAttributes.filter((a) => a !== key);
      continue;
    }
    next.attributes[key] = coerceValue(key, value, session.currency);
    next.skippedAttributes = next.skippedAttributes.filter((a) => a !== key);
  }
  return next;
}

const MAX_KEYWORDS_LEN = 80;

/** Append free-text to the accumulated `keywords`, de-duping words, capped. */
function appendKeywords(existing: unknown, addition: string): string {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const raw of `${typeof existing === "string" ? existing : ""} ${addition}`.split(/\s+/)) {
    const word = raw.trim();
    if (!word) continue;
    const key = word.toLowerCase().replace(/[.,]/g, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    words.push(word);
  }
  return words.join(" ").slice(0, MAX_KEYWORDS_LEN).trim();
}

/**
 * Refine an already-interviewed session from one free-text line the shopper typed
 * (e.g. after results, or via "add preference"). Structured attributes we can
 * parse are merged; the rest is kept as `keywords` so the search widens/narrows
 * accordingly. The session goes straight back to `readyToSearch`.
 */
export function refineSession(
  session: ProductSearchSession,
  input: { text: string; attributes?: Record<string, unknown> }
): ProductSearchSession {
  const withAttrs = input.attributes && Object.keys(input.attributes).length > 0
    ? editPreferences(session, input.attributes)
    : session;

  const keywords = appendKeywords(withAttrs.attributes.keywords, input.text.trim());
  const attributes = { ...withAttrs.attributes };
  if (keywords) attributes.keywords = keywords;

  const next: ProductSearchSession = {
    ...withAttrs,
    attributes,
    readyToSearch: true,
    updatedAt: new Date().toISOString(),
  };
  next.searchQueries = buildSearchQueries(next);
  return next;
}

/** Fold a validated LLM (or fallback) result into the session. */
export function applyConversationResult(
  session: ProductSearchSession,
  result: ProductConversationResult
): ProductSearchSession {
  const merged: Record<string, unknown> = { ...session.attributes };
  // LLM-extracted values only fill gaps — never overwrite what we already hold.
  for (const [key, value] of Object.entries(result.extractedAttributes)) {
    const safeKey = key.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
    if (!safeKey || safeKey in merged || session.skippedAttributes.includes(safeKey)) continue;
    if (value === undefined || value === null || value === "") continue;
    merged[safeKey] = coerceValue(safeKey, value, session.currency);
  }

  const asked = new Set(session.askedAttributes);
  if (result.nextQuestion) asked.add(result.nextQuestion.attribute);

  return {
    ...session,
    category: session.category ?? (result.category || null),
    normalizedProductName: session.normalizedProductName ?? (result.normalizedProductName || null),
    attributes: merged,
    askedAttributes: Array.from(asked),
    readyToSearch: result.readyToSearch,
    searchQueries: result.readyToSearch ? result.searchQueries : [],
    updatedAt: new Date().toISOString(),
  };
}

/** Max optional follow-ups once every required attribute is already resolved. */
const OPTIONAL_FOLLOW_UPS = 2;

/** How many questions this session is still allowed to ask. */
export function questionsRemaining(session: ProductSearchSession): number {
  const schema = getCategorySchema(session.category);
  const critical = schema?.compatibilityCritical ?? [];
  const criticalMissing = critical.some(
    (attr) => !(attr in session.attributes) && !session.skippedAttributes.includes(attr)
  );
  let cap = criticalMissing ? MAX_QUESTIONS_HARD : MAX_QUESTIONS;
  // A query that already supplied every required attribute (e.g. "laptop for
  // programming under ₹70,000") should not trigger a full four-question
  // interview — allow only a couple of optional refinements before searching.
  const askedAnyRequired = schema
    ? schema.required.some((attr) => session.askedAttributes.includes(attr))
    : false;
  if (schema && !askedAnyRequired && missingRequired(session).length === 0) {
    cap = Math.min(cap, OPTIONAL_FOLLOW_UPS);
  }
  return Math.max(0, cap - session.questionCount);
}

/** Attributes we still want, in priority order, excluding asked + skipped + held. */
export function outstandingAttributes(session: ProductSearchSession): {
  required: string[];
  optional: string[];
} {
  const schema = getCategorySchema(session.category);
  if (!schema) return { required: [], optional: [] };
  const held = (attr: string) =>
    attr in session.attributes ||
    session.skippedAttributes.includes(attr) ||
    session.askedAttributes.includes(attr);
  return {
    required: schema.required.filter((attr) => !held(attr)),
    optional: schema.optional.filter((attr) => !held(attr)),
  };
}

/** The list of still-missing *required* attributes (for the result contract). */
export function missingRequired(session: ProductSearchSession): string[] {
  const schema = getCategorySchema(session.category);
  if (!schema) return [];
  return schema.required.filter(
    (attr) => !(attr in session.attributes) && !session.skippedAttributes.includes(attr)
  );
}

export function questionAlreadyAsked(session: ProductSearchSession, question: AttributeQuestion | null): boolean {
  if (!question) return false;
  return (
    session.askedAttributes.includes(question.attribute) ||
    question.attribute in session.attributes ||
    session.skippedAttributes.includes(question.attribute)
  );
}
