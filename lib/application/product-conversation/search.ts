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
import { extractDomainMention, extractMerchant, extractNamedStore } from "@/lib/domain/taxonomy";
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
const PER_QUERY_TIMEOUT_MS = 13_000;
const MAX_QUERIES = 5;
const MAX_RESULTS = 12;
// When the shopper explicitly asks for "more options from more websites".
const BROAD_MAX_QUERIES = 8;
const BROAD_MAX_RESULTS = 24;

function attrText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** A store the shopper named — in the first query, a preference chip, or a typed refinement. */
function preferredMerchantFor(session: ProductSearchSession): string | undefined {
  // The refine step resolves a store and stores it verbatim (a name or a domain).
  const resolved = attrText(session.attributes.store) ?? attrText(session.attributes.retailer);
  if (resolved) return resolved;
  const haystacks = [
    session.originalQuery,
    attrText(session.attributes.keywords),
    attrText(session.attributes.preferredBrand),
    attrText(session.attributes.brand),
  ].filter(Boolean) as string[];
  for (const text of haystacks) {
    const merchant = extractMerchant(text) ?? extractNamedStore(text) ?? extractDomainMention(text);
    if (merchant) return merchant;
  }
  return undefined;
}

function constraintsForQuery(
  query: string,
  session: ProductSearchSession,
  preferredMerchant?: string,
  maxResults: number = MAX_RESULTS
): ConstraintSet {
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
    // A store named anywhere in the session wins over one parsed from this single
    // generated query (which is usually just keywords + budget).
    preferredMerchant: preferredMerchant ?? base.preferredMerchant,
    requestedCount: maxResults,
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
  const broaden = session.broadenSearch === true;
  const maxQueries = broaden ? BROAD_MAX_QUERIES : MAX_QUERIES;
  const maxResults = broaden ? BROAD_MAX_RESULTS : MAX_RESULTS;

  const queries = (
    session.searchQueries.length > 0 ? session.searchQueries : buildSearchQueries(session)
  ).slice(0, maxQueries);

  const key = cacheKey(session, queries);
  // A "get me more options" request deliberately skips the cached narrower run.
  const cached = broaden ? undefined : ttlGet<ProductSearchOutcome>(key);
  if (cached) {
    return { ...cached, diagnostics: { ...cached.diagnostics, cached: true } };
  }

  // Widening the net means no longer scoping to a single named store.
  const preferredMerchant = broaden ? undefined : preferredMerchantFor(session);

  const perQuery: ProductSearchOutcome["diagnostics"]["perQuery"] = [];
  const providerNotes = new Map<string, string>();
  const settled = await Promise.all(
    queries.map(async (query) => {
      try {
        const result = await withTimeout(
          searchMerchantCatalog(constraintsForQuery(query, session, preferredMerchant, maxResults)),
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
  const ranked = rankProducts(kept, session).slice(0, maxResults);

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
