/**
 * Conversational product-requirement collection — shared contracts.
 *
 * The flow: a broad query ("I want shoes") is turned into a short, category-aware
 * interview. Each turn returns a `ProductConversationResult`; the running state is
 * a `ProductSearchSession` held server-side. When enough is known we hand the
 * generated `searchQueries` to the existing catalog search.
 */

export type BudgetValue = {
  min: number;
  max: number;
  currency: string;
};

export type QuestionChoice = {
  label: string;
  value: string;
};

export type AttributeQuestion = {
  /** Attribute this question fills, e.g. "shoeType". */
  attribute: string;
  /** Short question shown to the shopper. */
  text: string;
  choices: QuestionChoice[];
  /** Whether a free-text "Other" answer is offered. */
  allowCustomAnswer: boolean;
  /** Whether a "No preference" chip is offered. */
  allowNoPreference: boolean;
};

/** Strict structured output contract the LLM must follow (and the fallback mirrors). */
export interface ProductConversationResult {
  category: string;
  normalizedProductName: string;
  extractedAttributes: Record<string, unknown>;
  missingRequiredAttributes: string[];
  nextQuestion: AttributeQuestion | null;
  readyToSearch: boolean;
  searchQueries: string[];
}

/** Running state of one product-search interview. */
export interface ProductSearchSession {
  sessionId: string;
  originalQuery: string;
  country: string;
  currency: string;
  location: string | null;
  category: string | null;
  normalizedProductName: string | null;
  attributes: Record<string, unknown>;
  /** Attributes we have already put a question to the shopper for. */
  askedAttributes: string[];
  /** Attributes the shopper explicitly had "no preference" on. */
  skippedAttributes: string[];
  /** Number of questions asked so far (caps the interview length). */
  questionCount: number;
  readyToSearch: boolean;
  searchQueries: string[];
  /**
   * The shopper asked to widen the net ("get me more options from more websites").
   * The search then bypasses its cache, ignores any single preferred store, and
   * pulls a larger result set. Cleared once a fresh interview / new product starts.
   */
  broadenSearch?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Sentinel answer values understood by the engine. */
export const NO_PREFERENCE = "__no_preference__";
export const SEARCH_NOW = "__search_now__";

/** One seller's offer for a normalized product. */
export type SellerOffer = {
  merchant: string;
  price: number;
  currency: string;
  productUrl: string;
  inStock?: boolean;
  deliveryInformation?: string;
  source: string;
};

/** Cross-source normalized product with grouped seller offers. */
export interface NormalizedProduct {
  id: string;
  title: string;
  description?: string;
  category?: string;
  brand?: string;
  price: number;
  originalPrice?: number;
  currency: string;
  merchant: string;
  productUrl: string;
  imageUrl?: string;
  rating?: number;
  reviewCount?: number;
  deliveryInformation?: string;
  inStock?: boolean;
  attributes: Record<string, unknown>;
  offers: SellerOffer[];
  source: string;
  lastCheckedAt: string;
}

export type RankingLabel =
  | "Best overall"
  | "Best value"
  | "Best rated"
  | "Lowest price"
  | "Fastest delivery"
  | "Closest preference match";

export interface RankedProduct {
  product: NormalizedProduct;
  score: number;
  /** 0..1 sub-scores kept for transparency / debugging. */
  breakdown: {
    preference: number;
    merchantTrust: number;
    rating: number;
    priceValue: number;
    reviewConfidence: number;
    delivery: number;
    freshness: number;
  };
  labels: RankingLabel[];
  /** Short, factual reason this product is recommended. */
  explanation: string;
  tryOnEligible: boolean;
}

export interface ProductSearchOutcome {
  products: RankedProduct[];
  queries: string[];
  totalFound: number;
  /** When empty: which filters look too tight and how to relax them. */
  relaxSuggestions: string[];
  diagnostics: {
    perQuery: { query: string; found: number; ok: boolean; error?: string }[];
    deduped: number;
    filteredOut: number;
    cached: boolean;
    /** Distinct provider sources that contributed to the shown results. */
    sources: string[];
    /** Providers that were tried but returned nothing, with why (e.g. "rate_limited"). */
    providerNotes: { name: string; reason: string }[];
  };
}
