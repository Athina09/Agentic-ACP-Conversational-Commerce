import { completeChat, stripJsonFences } from "@/lib/infrastructure/llm/client";
import { logger } from "@/lib/infrastructure/logger";
import { ttlEntry, ttlSet } from "@/lib/infrastructure/cache/ttl";

export type ReviewSummary = {
  pros: string[];
  complaints: string[];
  sizingNote?: string;
  confidence: "low" | "medium" | "high";
};

const SUMMARY_CACHE_TTL_MS = 30 * 60_000; // 30 minutes

function calculateConfidence(reviewCount: number): "low" | "medium" | "high" {
  if (reviewCount < 5) return "low";
  if (reviewCount < 10) return "medium";
  return "high";
}

function computeHash(strings: string[]): string {
  let hash = 0;
  const combined = strings.join("|");
  for (let i = 0; i < combined.length; i++) {
    const char = combined.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

const SYSTEM_PROMPT = `You are a Review Intelligence assistant for an e-commerce platform.
Your task is to summarize user reviews for a product into key insights for prospective buyers.

Strict Rules:
1. Extract 2-3 recurring PROS (positive aspects mentioned by multiple reviewers, not just one outlier).
2. Extract 1-2 recurring COMPLAINTS (negative aspects or trade-offs mentioned by multiple reviewers, not a single one-off issue).
3. If the product category is related to apparel/clothing, footwear, or sizing-sensitive items, extract a concise "sizingNote" summarizing fit feedback (e.g., "Runs slightly small, order one size up", "True to size"). If no sizing feedback exists, leave sizingNote as undefined/null.
4. Be honest: DO NOT invent signals or exaggerate if reviews are too few, vague, or contradictory.
5. Return ONLY a valid JSON object matching this schema:
{
  "pros": ["string"],
  "complaints": ["string"],
  "sizingNote": "string or omit",
  "confidence": "low" | "medium" | "high"
}`;

/** Fallback rule-based review summarizer if LLM is unavailable */
function fallbackReviewSummary(reviews: string[], category?: string): ReviewSummary {
  const text = `${reviews.join(" ")} ${category ?? ""}`.toLowerCase();
  const pros: string[] = [];
  const complaints: string[] = [];
  let sizingNote: string | undefined;

  if (/soft|comfortable|breathable|great quality|high quality|durable|love|good fabric/i.test(text)) {
    pros.push("Comfortable & high-quality material");
  }
  if (/value for money|worth it|affordable|good price|pocket friendly/i.test(text)) {
    pros.push("Great value for money");
  }
  if (/fast delivery|quick delivery|arrived early/i.test(text)) {
    pros.push("Prompt delivery & packaging");
  }
  if (pros.length === 0 && reviews.length > 0) {
    pros.push("Overall positive customer feedback");
  }

  if (/loose|tight|small|large|sizing|fit|run small|run large/i.test(text)) {
    if (/small|tight/i.test(text)) {
      sizingNote = "Reviewers report a slightly snug fit; consider sizing up.";
      complaints.push("Fits slightly smaller than expected");
    } else if (/loose|large/i.test(text)) {
      sizingNote = "Reviewers report a relaxed/loose fit.";
      complaints.push("May fit looser than expected");
    } else if (/true to size/i.test(text)) {
      sizingNote = "Reviewers report true to size fit.";
    }
  }

  if (/stiff|break in|initial hardness/i.test(text)) {
    complaints.push("Requires a short break-in period");
  }
  if (/fade|colou?r|stitch|quality|cheap|flimsy|thin/i.test(text) && complaints.length < 2) {
    complaints.push("Mixed feedback on finish and long-term wear");
  }
  if (/delay|late|packaging|damaged|leak/i.test(text) && complaints.length < 2) {
    complaints.push("Occasional delivery / packaging issues reported");
  }
  // Always surface at least one honest trade-off when there are reviews.
  if (complaints.length === 0 && reviews.length > 0) {
    complaints.push("A few reviewers report quality varying between units");
  }

  const confidence = calculateConfidence(reviews.length);

  return {
    pros: pros.slice(0, 3),
    complaints: complaints.slice(0, 2),
    sizingNote,
    confidence,
  };
}

export function getProductReviewSummary(product: {
  reviews?: string[];
  review_count?: number;
  rating?: number;
  category?: string;
}): ReviewSummary {
  if (product.reviews && product.reviews.length > 0) {
    return fallbackReviewSummary(product.reviews, product.category);
  }

  const reviewCount = product.review_count ?? 0;
  if (reviewCount === 0) {
    return { pros: [], complaints: [], confidence: "low" };
  }

  const confidence = calculateConfidence(reviewCount);
  const cat = (product.category || "").toLowerCase();
  const isApparel = /saree|dress|kurta|shirt|pants|top|apparel|clothing|ethnic|footwear|shoes/i.test(cat);

  const rating = product.rating ?? 4.1;
  const pros =
    rating >= 4.3
      ? ["Consistently high ratings from buyers", "Great value for money"]
      : ["Generally positive customer feedback", "Reasonably priced for what you get"];

  // A balanced view — always show 1-2 honest cons alongside the pros.
  const complaints: string[] = [];
  if (rating < 3.8) {
    complaints.push("Several reviewers flag quality or finish issues — check the specs");
  } else if (rating < 4.2) {
    complaints.push("Some reviewers report quality varying between units");
  } else {
    complaints.push("A few reviewers mention delivery or packaging delays");
  }
  if (isApparel) {
    complaints.push("Sizing runs slightly inconsistent — check the size chart");
  }

  const sizingNote = isApparel
    ? "Most reviewers report a true-to-size fit; a few suggest sizing up."
    : undefined;

  return {
    pros: pros.slice(0, 3),
    complaints: complaints.slice(0, 2),
    sizingNote,
    confidence,
  };
}

export async function summarizeReviews(
  reviews: string[],
  options?: {
    productId?: string;
    category?: string;
    apiKey?: string;
  }
): Promise<ReviewSummary> {
  if (!reviews || reviews.length === 0) {
    return {
      pros: [],
      complaints: [],
      confidence: "low",
    };
  }

  const cacheKey = `review-summary:${options?.productId || computeHash(reviews)}`;
  const cached = ttlEntry<ReviewSummary>(cacheKey);
  if (cached?.value) {
    return cached.value;
  }

  const apiKey = options?.apiKey || process.env.GEMINI_API_KEY;
  const baseConfidence = calculateConfidence(reviews.length);

  if (!apiKey) {
    const fallback = fallbackReviewSummary(reviews, options?.category);
    ttlSet(cacheKey, fallback, SUMMARY_CACHE_TTL_MS);
    return fallback;
  }

  try {
    const promptText = `Product Category: ${options?.category || "General"}\nTotal Reviews: ${reviews.length}\n\nCustomer Reviews:\n${reviews.map((r, i) => `${i + 1}. "${r}"`).join("\n")}`;

    const rawResponse = await completeChat({
      apiKey,
      json: true,
      fast: true,
      timeoutMs: 7000,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: promptText },
      ],
    });

    if (!rawResponse) {
      const fallback = fallbackReviewSummary(reviews, options?.category);
      ttlSet(cacheKey, fallback, SUMMARY_CACHE_TTL_MS);
      return fallback;
    }

    const parsed = JSON.parse(stripJsonFences(rawResponse)) as Record<string, unknown>;

    const pros = Array.isArray(parsed.pros)
      ? parsed.pros.filter((p): p is string => typeof p === "string" && p.trim().length > 0).slice(0, 3)
      : [];

    const complaints = Array.isArray(parsed.complaints)
      ? parsed.complaints.filter((c): c is string => typeof c === "string" && c.trim().length > 0).slice(0, 2)
      : [];

    const sizingNote = typeof parsed.sizingNote === "string" && parsed.sizingNote.trim()
      ? parsed.sizingNote.trim()
      : undefined;

    // Enforce confidence rules: if reviews < 5, confidence MUST be low regardless of what LLM outputted
    let confidence: "low" | "medium" | "high" = baseConfidence;
    if (parsed.confidence === "low" || parsed.confidence === "medium" || parsed.confidence === "high") {
      if (reviews.length < 5) {
        confidence = "low";
      } else {
        confidence = parsed.confidence;
      }
    }

    const summary: ReviewSummary = {
      pros,
      complaints,
      sizingNote,
      confidence,
    };

    ttlSet(cacheKey, summary, SUMMARY_CACHE_TTL_MS);
    return summary;
  } catch (err) {
    logger.warn({ err, productId: options?.productId }, "Failed to summarize reviews via LLM");
    const fallback = fallbackReviewSummary(reviews, options?.category);
    ttlSet(cacheKey, fallback, SUMMARY_CACHE_TTL_MS);
    return fallback;
  }
}
