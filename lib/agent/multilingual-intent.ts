import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { mergeFollowUp, parseIntentHeuristic } from "@/lib/domain/shopping/intent";
import { sanitizeUtterance } from "@/lib/domain/sanitize";
import { completeChat, stripJsonFences } from "@/lib/infrastructure/llm/client";
import { resolveApiKey } from "@/lib/infrastructure/llm/keys";
import { extractSearchQuery } from "@/lib/domain/shopping/search-query";

const MULTILINGUAL_SYSTEM_PROMPT = `You are an expert multilingual e-commerce intent parser for Indian shoppers.
The user message may be in English, Hindi (Devanagari script or Hinglish in Latin script), Tamil (Tamil script or Tanglish in Latin script), or mixed code (e.g., "bhai shirt chahiye office ke liye, thoda formal wala", "trail shoes irukka 1500 kulla vendum", "அலுவலக சட்டைகள் வேண்டும்").

Understand the input natively in its original language without requiring translation first. Extract structured search constraints matching this exact JSON schema:

{
  "searchQuery": "string (REQUIRED - clean English search terms for catalog search, e.g. 'formal office shirt', 'trail running shoes', 'silk saree')",
  "productNoun": "string | null (e.g. 'shirt', 'shoes', 'saree', 'kurta', 'laptop', 'milk')",
  "audience": "'women' | 'men' | null",
  "category": "string | null (e.g. 'clothing', 'ethnic', 'footwear', 'electronics', 'grocery', 'beauty')",
  "brand": "string | null",
  "maxPrice": "number | null (numeric budget ceiling or target in INR, e.g. 1500 for '1500 kulla')",
  "priceIntent": "'cap' | 'around' | null ('cap' for max/under/below/kulla; 'around' for for/near/about)",
  "occasion": "string | null (e.g. 'office', 'wedding', 'party', 'diwali', 'casual', 'running')",
  "useCase": "string | null (e.g. 'office clothing', 'running footwear')",
  "maxDeliveryDays": "number | null",
  "preferredMerchant": "string | null (e.g. 'Amazon', 'Flipkart', 'Myntra', 'Zepto', 'BlinkIt')",
  "compatibility": "string[] | null"
}

Return ONLY valid JSON matching this schema.`;

/**
 * Parses user shopping intent using Gemini LLM for multilingual / code-mixed input.
 * Falls back gracefully to the rule-based heuristic parser if API key is missing or call fails.
 */
export async function parseIntentWithGemini(
  message: string,
  previous?: ConstraintSet
): Promise<ConstraintSet> {
  const sanitized = sanitizeUtterance(message);
  const fallback = () => {
    const next = parseIntentHeuristic(sanitized);
    return previous ? mergeFollowUp(previous, next, message) : next;
  };

  const apiKey = resolveApiKey();
  if (!apiKey) {
    return fallback();
  }

  try {
    const response = await completeChat({
      apiKey,
      timeoutMs: 6000,
      json: true,
      temperature: 0.1,
      fast: true,
      messages: [
        { role: "system", content: MULTILINGUAL_SYSTEM_PROMPT },
        { role: "user", content: message },
      ],
    });

    if (!response) {
      return fallback();
    }

    const clean = stripJsonFences(response);
    const parsed = JSON.parse(clean) as Partial<ConstraintSet>;

    const searchQuery =
      typeof parsed.searchQuery === "string" && parsed.searchQuery.trim()
        ? parsed.searchQuery.trim()
        : extractSearchQuery(sanitized) || sanitized;

    const extracted: ConstraintSet = {
      rawUtterance: message,
      searchQuery,
      productNoun: typeof parsed.productNoun === "string" ? parsed.productNoun : undefined,
      audience: parsed.audience === "women" || parsed.audience === "men" ? parsed.audience : undefined,
      category: typeof parsed.category === "string" ? parsed.category : undefined,
      brand: typeof parsed.brand === "string" ? parsed.brand : undefined,
      maxPrice: typeof parsed.maxPrice === "number" && parsed.maxPrice > 0 ? Math.round(parsed.maxPrice) : undefined,
      priceIntent: parsed.priceIntent === "around" ? "around" : parsed.maxPrice ? "cap" : undefined,
      occasion: typeof parsed.occasion === "string" ? parsed.occasion : undefined,
      useCase: typeof parsed.useCase === "string" ? parsed.useCase : undefined,
      maxDeliveryDays: typeof parsed.maxDeliveryDays === "number" ? parsed.maxDeliveryDays : undefined,
      preferredMerchant: typeof parsed.preferredMerchant === "string" ? parsed.preferredMerchant : undefined,
      compatibility: Array.isArray(parsed.compatibility) ? parsed.compatibility.filter((item): item is string => typeof item === "string") : undefined,
    };

    if (!previous) {
      return extracted;
    }

    return mergeFollowUp(previous, extracted, message);
  } catch (error) {
    console.warn("Multilingual intent parsing failed, falling back to heuristic:", error);
    return fallback();
  }
}
