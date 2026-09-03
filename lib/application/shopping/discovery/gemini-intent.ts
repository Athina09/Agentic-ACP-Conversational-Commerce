import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { parseIntentHeuristic, mergeIntent } from "@/lib/domain/shopping/intent";
import { extractProductNoun } from "@/lib/domain/shopping/search-query";
import { normalizeCategory } from "@/lib/domain/taxonomy";
import { completeChat, stripJsonFences } from "@/lib/infrastructure/llm/client";
import { logger } from "@/lib/infrastructure/logger";

export const SEARCH_PRODUCTS_TOOL = {
  name: "searchProducts",
  description:
    "Search multiple product sources for shopping results. Use when the user wants products, a top-N list, or to refine filters.",
  parameters: {
    type: "OBJECT",
    properties: {
      query: { type: "STRING", description: "Short catalog search query in English keywords" },
      category: { type: "STRING" },
      requestedCount: { type: "INTEGER" },
      minPrice: { type: "NUMBER" },
      maxPrice: { type: "NUMBER" },
      brands: { type: "ARRAY", items: { type: "STRING" } },
      excludedBrands: { type: "ARRAY", items: { type: "STRING" } },
      colors: { type: "ARRAY", items: { type: "STRING" } },
      sizes: { type: "ARRAY", items: { type: "STRING" } },
      styles: { type: "ARRAY", items: { type: "STRING" } },
      useCase: { type: "STRING" },
      sortBy: {
        type: "STRING",
        enum: ["relevance", "price_low", "price_high", "rating", "best"],
      },
      language: { type: "STRING" },
    },
    required: ["query"],
  },
} as const;

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return items.length ? items : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asInt(value: unknown): number | undefined {
  const n = asNumber(value);
  return n !== undefined ? Math.round(n) : undefined;
}

export function constraintsFromToolArgs(
  args: Record<string, unknown>,
  fallbackUtterance: string
): ConstraintSet {
  const query = typeof args.query === "string" && args.query.trim() ? args.query.trim() : fallbackUtterance;
  const heuristic = parseIntentHeuristic(fallbackUtterance);
  const llm: ConstraintSet = {
    rawUtterance: fallbackUtterance,
    searchQuery: query,
    productNoun: extractProductNoun(query),
    category: normalizeCategory(typeof args.category === "string" ? args.category : undefined),
    requestedCount: asInt(args.requestedCount),
    minPrice: asNumber(args.minPrice),
    maxPrice: asNumber(args.maxPrice),
    brands: asStringArray(args.brands),
    brand: asStringArray(args.brands)?.[0],
    excludedBrands: asStringArray(args.excludedBrands),
    colors: asStringArray(args.colors),
    sizes: asStringArray(args.sizes),
    styles: asStringArray(args.styles),
    useCase: typeof args.useCase === "string" ? args.useCase : undefined,
    sortBy:
      args.sortBy === "relevance" ||
      args.sortBy === "price_low" ||
      args.sortBy === "price_high" ||
      args.sortBy === "rating" ||
      args.sortBy === "best"
        ? args.sortBy
        : undefined,
    language: typeof args.language === "string" ? args.language : undefined,
    priceIntent: asNumber(args.maxPrice) ? "cap" : undefined,
  };
  return mergeIntent(heuristic, llm);
}

export async function extractSearchIntentWithGemini(input: {
  apiKey?: string;
  utterance: string;
  history?: { role: string; text: string }[];
  previous?: ConstraintSet;
}): Promise<ConstraintSet | null> {
  if (!input.apiKey) return null;
  const history = (input.history ?? [])
    .filter((turn) => turn.text?.trim())
    .slice(-8)
    .map((turn) => `${turn.role}: ${turn.text.trim().slice(0, 240)}`)
    .join("\n");
  const content = await completeChat({
    apiKey: input.apiKey,
    json: true,
    fast: true,
    maxModels: 1,
    timeoutMs: 6000,
    temperature: 0.1,
    messages: [
      {
        role: "system",
        content: `You turn a shopper's chat message into catalog search keywords for India (Amazon, Flipkart, Myntra, Blinkit, Zepto).
Understand English, Hindi, Hinglish, Tamil, Tanglish, and mixed language.
Return ONLY JSON:
{"query":"english keywords","category":"","requestedCount":null,"minPrice":null,"maxPrice":null,"brands":[],"excludedBrands":[],"colors":[],"sizes":[],"styles":[],"useCase":"","sortBy":"best","language":"","persona":""}
query rules:
- 2 to 8 marketplace keywords a buyer would type, e.g. "bluetooth earphones", "iphone 16 pro max", "banarasi silk saree"
- Keep brand, model, color, and product type from THIS message, but FIX spelling mistakes in brand names (e.g., amzon/amamzona -> amazon, flipcart -> flipkart)
- Translate to English product terms (earphones not "bluetooth device")
Use conversation context for follow-ups like "only black", "not Nike", "top 10", "cheaper", "nearby style".
Keep the same product type from the previous turn unless the user names a new item.
Do not copy a previous budget unless the latest message restates it or says cheaper/under.
If the user asks for general recommendations, trending items, or "what to buy" without specifying a product, generate a diverse query of popular product categories (e.g., "smartphones sneakers watches shirts"). Do NOT return an empty query for these intents.
Never invent a product name. If this is not a product search or general recommendation request, return {"query":""}.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          utterance: input.utterance,
          previous: input.previous ?? null,
          history,
        }),
      },
    ],
  });
  if (!content) return null;
  try {
    const parsed = JSON.parse(stripJsonFences(content)) as Record<string, unknown>;
    if (typeof parsed.query !== "string" || !parsed.query.trim()) return null;
    return constraintsFromToolArgs(parsed, input.utterance);
  } catch (error) {
    logger.warn({ error }, "gemini search intent parse failed");
    return null;
  }
}
