/**
 * Validate + sanitize LLM output before it is shown or used in a search.
 *
 * The model is asked for a `ProductConversationResult`; we never trust it. This
 * module: parses with zod, strips prompt-injection / control characters from all
 * free text, clamps question/choice counts, de-dupes choices, drops empty or
 * over-long queries, and bounds budget numbers.
 */

import { z } from "zod";
import type {
  AttributeQuestion,
  ProductConversationResult,
  QuestionChoice,
} from "@/lib/domain/product-conversation/types";

const MAX_QUESTION_TEXT = 160;
const MAX_CHOICES = 8;
const MAX_CHOICE_LABEL = 48;
const MAX_QUERIES = 6;
const MAX_QUERY_LEN = 160;
const MAX_ATTR_KEYS = 40;

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(previous|prior|above) (instructions?|prompts?|rules?)/gi,
  /disregard (the )?(system|previous) (prompt|message|instructions?)/gi,
  /you are now (a|an) /gi,
  /\bsystem\s*:/gi,
  /\bassistant\s*:/gi,
  /<\/?(?:system|user|assistant)>/gi,
];

function stripControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    out += code >= 32 && code !== 127 ? input[i] : " ";
  }
  return out;
}

export function scrubText(value: unknown, max = MAX_QUESTION_TEXT): string {
  if (typeof value !== "string") return "";
  let text = stripControlChars(value);
  for (const pattern of INJECTION_PATTERNS) text = text.replace(pattern, " ");
  text = text.replace(/```[\s\S]*?```/g, " ").replace(/\s+/g, " ").trim();
  return text.slice(0, max);
}

const choiceSchema = z.object({
  label: z.string(),
  value: z.string(),
});

const questionSchema = z.object({
  attribute: z.string(),
  text: z.string(),
  choices: z.array(choiceSchema).optional().default([]),
  allowCustomAnswer: z.boolean().optional().default(true),
  allowNoPreference: z.boolean().optional().default(true),
});

const rawResultSchema = z.object({
  category: z.string().optional().default(""),
  normalizedProductName: z.string().optional().default(""),
  extractedAttributes: z.record(z.string(), z.unknown()).optional().default({}),
  missingRequiredAttributes: z.array(z.string()).optional().default([]),
  nextQuestion: questionSchema.nullable().optional().default(null),
  readyToSearch: z.boolean().optional().default(false),
  searchQueries: z.array(z.string()).optional().default([]),
});

function clampMoney(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(Math.max(Math.round(value), 0), 100_000_000);
}

function sanitizeChoices(choices: QuestionChoice[]): QuestionChoice[] {
  const seen = new Set<string>();
  const out: QuestionChoice[] = [];
  for (const choice of choices) {
    const label = scrubText(choice.label, MAX_CHOICE_LABEL);
    let value = scrubText(choice.value, MAX_CHOICE_LABEL) || label.toLowerCase();
    value = value.replace(/\s+/g, "_").toLowerCase();
    if (!label || seen.has(value)) continue;
    seen.add(value);
    out.push({ label, value });
    if (out.length >= MAX_CHOICES) break;
  }
  return out;
}

function sanitizeAttributes(attrs: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of Object.entries(attrs)) {
    if (count >= MAX_ATTR_KEYS) break;
    const safeKey = key.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
    if (!safeKey) continue;
    count += 1;
    if (typeof value === "string") out[safeKey] = scrubText(value, 80);
    else if (typeof value === "number" && Number.isFinite(value)) out[safeKey] = value;
    else if (typeof value === "boolean") out[safeKey] = value;
    else if (value && typeof value === "object") {
      const v = value as Record<string, unknown>;
      if (typeof v.max === "number" || typeof v.min === "number") {
        out[safeKey] = {
          min: clampMoney(v.min) ?? 0,
          max: clampMoney(v.max) ?? Number.MAX_SAFE_INTEGER,
          currency: typeof v.currency === "string" ? scrubText(v.currency, 8) || "INR" : "INR",
        };
      }
    }
  }
  return out;
}

function sanitizeQueries(queries: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of queries) {
    const query = scrubText(raw, MAX_QUERY_LEN);
    const key = query.toLowerCase();
    if (query.length < 3 || seen.has(key)) continue;
    seen.add(key);
    out.push(query);
    if (out.length >= MAX_QUERIES) break;
  }
  return out;
}

function sanitizeQuestion(question: z.infer<typeof questionSchema> | null): AttributeQuestion | null {
  if (!question) return null;
  const attribute = question.attribute.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
  const text = scrubText(question.text, MAX_QUESTION_TEXT);
  if (!attribute || !text) return null;
  return {
    attribute,
    text,
    choices: sanitizeChoices(question.choices ?? []),
    allowCustomAnswer: Boolean(question.allowCustomAnswer),
    allowNoPreference: Boolean(question.allowNoPreference),
  };
}

export type ValidationResult =
  | { ok: true; value: ProductConversationResult }
  | { ok: false; error: string };

/** Parse + sanitize a raw JSON value into a trusted `ProductConversationResult`. */
export function validateConversationResult(raw: unknown): ValidationResult {
  const parsed = rawResultSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "invalid shape" };
  }
  const data = parsed.data;
  const nextQuestion = sanitizeQuestion(data.nextQuestion ?? null);
  const searchQueries = sanitizeQueries(data.searchQueries ?? []);
  const readyToSearch = Boolean(data.readyToSearch) && !nextQuestion;

  if (!readyToSearch && !nextQuestion) {
    return { ok: false, error: "no next question and not ready" };
  }
  if (readyToSearch && searchQueries.length === 0) {
    return { ok: false, error: "ready but no search queries" };
  }

  return {
    ok: true,
    value: {
      category: scrubText(data.category, 40).toLowerCase(),
      normalizedProductName: scrubText(data.normalizedProductName, 80),
      extractedAttributes: sanitizeAttributes(data.extractedAttributes ?? {}),
      missingRequiredAttributes: (data.missingRequiredAttributes ?? [])
        .map((a) => a.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40))
        .filter(Boolean)
        .slice(0, 12),
      nextQuestion,
      readyToSearch,
      searchQueries,
    },
  };
}
