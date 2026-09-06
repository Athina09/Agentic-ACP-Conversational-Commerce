/**
 * Run the collected interview against the existing catalog search.
 *
 * - builds a `ConstraintSet` per generated query (heuristic parse + session
 *   attribute overlay) and runs them in parallel through `searchMerchantCatalog`;
 * - normalizes + groups results into `NormalizedProduct`s with seller offers;
 * - applies preference hard filters, then the weighted ranking;
 * - caches the whole outcome briefly so repeated "Search" taps are instant;
 * - on an empty result, explains which filters to relax.
 */

import { parseIntentHeuristic, type ConstraintSet } from "@/lib/domain/shopping/intent";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";
import { ttlGet, ttlSet } from "@/lib/infrastructure/cache/ttl";
import { logger } from "@/lib/infrastructure/logger";
import type {
  BudgetValue,
  ProductSearchOutcome,
  ProductSearchSession,
} from "@/lib/domain/product-conversation/types";
import { buildSearchQueries } from "@/lib/domain/product-conversation/search-queries";
import { normalizeAndGroup } from "@/lib/domain/product-conversation/normalize";
import { applyHardFilters, rankProducts, relaxationSuggestions } from "@/lib/domain/product-conversation/rank";

const CACHE_TTL_MS = 5 * 60_000;
const PER_QUERY_TIMEOUT_MS = 9_000;
const MAX_QUERIES = 5;
const MAX_RESULTS = 12;

function attrText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function constraintsForQuery(query: string, session: ProductSearchSession): ConstraintSet {
  const base = parseIntentHeuristic(query);
  const budget = session.attributes.budget as BudgetValue | undefined;
  const colour = attrText(session.attributes.colour);
  const brand =
    attrText(session.attributes.preferredBrand) ??
    attrText(session.attributes.brand) ??
    base.brand;

  const hasMax = Boolean(budget && budget.max > 0 && budget.max < Number.MAX_SAFE_INTEGER);
  return {
    ...base,
    searchQuery: query,
    category: base.category ?? mapCategory(session.category),
    maxPrice: hasMax ? budget!.max : base.maxPrice,
    // Deliberately no minPrice: a budget band's lower bound is a preference the
    // ranker applies, not an upstream hard filter that would drop good cheaper hits.
    minPrice: undefined,
    priceIntent: hasMax ? "cap" : base.priceIntent,
    colors: colour ? Array.from(new Set([...(base.colors ?? []), colour.toLowerCase()])) : base.colors,
    // Size rarely appears in marketplace titles; keep it out of the provider
    // query filter (the ranker still favours a stated size) to avoid empty pages.
    sizes: base.sizes,
    brand,
    brands: brand ? Array.from(new Set([...(base.brands ?? []), brand])) : base.brands,
    requestedCount: MAX_RESULTS,
    rawUtterance: session.originalQuery,
  };
}

function mapCategory(category: string | null): string | undefined {
  switch (category) {
    case "shoes":
      return "footwear";
    case "saree":
      return "ethnic";
    case "dress":
      return "clothing";
    case "phone":
    case "laptop":
      return "electronics";
    case "furniture":
      return "home";
    case "appliance":
      return "home";
    default:
      return category ?? undefined;
  }
}

function cacheKey(session: ProductSearchSession, queries: string[]): string {
  return JSON.stringify({
    c: session.category,
    a: session.attributes,
    q: queries,
    m: session.country,
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<T>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer!);
  }
}

export async function runProductSearch(session: ProductSearchSession): Promise<ProductSearchOutcome> {
  const queries = (
    session.searchQueries.length > 0 ? session.searchQueries : buildSearchQueries(session)
  ).slice(0, MAX_QUERIES);

  const key = cacheKey(session, queries);
  const cached = ttlGet<ProductSearchOutcome>(key);
  if (cached) {
    return { ...cached, diagnostics: { ...cached.diagnostics, cached: true } };
  }

  const perQuery: ProductSearchOutcome["diagnostics"]["perQuery"] = [];
  const providerNotes = new Map<string, string>();
  const settled = await Promise.all(
    queries.map(async (query) => {
      try {
        const result = await withTimeout(
          searchMerchantCatalog(constraintsForQuery(query, session)),
          PER_QUERY_TIMEOUT_MS
        );
        for (const m of result.meta?.merchants ?? []) {
          if (!m.ok && m.error && !providerNotes.has(m.name)) providerNotes.set(m.name, m.error);
        }
        perQuery.push({ query, found: result.products.length, ok: true });
        return result.products;
      } catch (error) {
        const message = error instanceof Error ? error.message : "search failed";
        perQuery.push({ query, found: 0, ok: false, error: message });
        logger.warn({ query, error: message }, "product-conversation query failed");
        return [];
      }
    })
  );

  const rawProducts = settled.flat();
  const totalFound = rawProducts.length;
  const normalized = normalizeAndGroup(rawProducts, session.currency);
  const { kept, removed } = applyHardFilters(normalized, session);
  const ranked = rankProducts(kept, session).slice(0, MAX_RESULTS);

  const outcome: ProductSearchOutcome = {
    products: ranked,
    queries,
    totalFound,
    relaxSuggestions: ranked.length === 0 ? relaxationSuggestions(session, removed) : [],
    diagnostics: {
      perQuery,
      deduped: totalFound - normalized.length,
      filteredOut: removed.length,
      cached: false,
      sources: Array.from(new Set(ranked.map((r) => r.product.source))).sort(),
      providerNotes: Array.from(providerNotes, ([name, reason]) => ({ name, reason })),
    },
  };

  if (ranked.length > 0) ttlSet(key, outcome, CACHE_TTL_MS);
  return outcome;
}
