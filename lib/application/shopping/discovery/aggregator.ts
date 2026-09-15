import { logger } from "@/lib/infrastructure/logger";
import type { Product } from "@/lib/domain/product";
import { shopCandidateLimit } from "@/lib/domain/shopping/candidates";
import { catalogSearchQuery } from "@/lib/domain/shopping/search-query";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
import { quickCommerceConfigured } from "@/lib/infrastructure/merchants/quickcommerce";
import { cacheGet, cacheKey, cacheSet } from "@/lib/application/shopping/discovery/cache";
import { deduplicateProducts } from "@/lib/application/shopping/discovery/deduplicator";
import { filterDiscoveredProducts } from "@/lib/application/shopping/discovery/filter";
import { normalizeProduct } from "@/lib/application/shopping/discovery/normalizer";
import { rankDiscoveredProducts } from "@/lib/application/shopping/discovery/ranker";
import { amazonProvider } from "@/lib/application/shopping/discovery/providers/amazon";
import { bigCommerceProvider } from "@/lib/application/shopping/discovery/providers/bigcommerce";
import { dummyJsonProvider } from "@/lib/application/shopping/discovery/providers/dummyjson";
import { localCatalogProvider } from "@/lib/application/shopping/discovery/providers/local";
import { merchantScraperProvider } from "@/lib/application/shopping/discovery/providers/merchant-scraper";
import { quickCommerceProvider } from "@/lib/application/shopping/discovery/providers/quickcommerce";
import { scrapeProvider } from "@/lib/application/shopping/discovery/providers/scrape";
import { webSearchProvider } from "@/lib/application/shopping/discovery/providers/websearch";
import type {
  DiscoveryMeta,
  ProductProvider,
  ProductSearchQuery,
  ProviderResult,
} from "@/lib/application/shopping/discovery/types";

const SECONDARY: ProductProvider[] = [localCatalogProvider, scrapeProvider, merchantScraperProvider];

const DEFAULT_PROVIDER_TIMEOUT_MS = 8_000;

function liveProviders(qcOn: boolean, serpOn: boolean): ProductProvider[] {
  if (process.env.PRODUCT_DISCOVERY_MODE === "direct") return [scrapeProvider, merchantScraperProvider];
  if (qcOn && serpOn) return [scrapeProvider, merchantScraperProvider, quickCommerceProvider, webSearchProvider];
  if (qcOn) return [scrapeProvider, merchantScraperProvider, quickCommerceProvider];
  const rest: ProductProvider[] = [scrapeProvider, merchantScraperProvider, dummyJsonProvider, amazonProvider, bigCommerceProvider];
  if (serpOn) rest.push(webSearchProvider);
  return rest;
}

function fillProviders(qcOn: boolean): ProductProvider[] {
  if (process.env.PRODUCT_DISCOVERY_MODE === "direct") return [];
  if (qcOn) return [amazonProvider, bigCommerceProvider];
  return SECONDARY;
}

function lastResortProviders(qcOn: boolean, serpOn: boolean): ProductProvider[] {
  if (process.env.PRODUCT_DISCOVERY_MODE === "direct") return [];
  if (qcOn) return serpOn ? [] : [webSearchProvider];
  return SECONDARY;
}

/** Keep both live catalogs visible instead of letting one source dominate rank. */
function blendLiveSources(products: Product[], needed: number): Product[] {
  const qc = products.filter((product) => product.source === "quickcommerce");
  const serp = products.filter((product) => product.source === "websearch");
  if (qc.length === 0 || serp.length === 0) return products;
  const rest = products.filter(
    (product) => product.source !== "quickcommerce" && product.source !== "websearch"
  );
  const mixed: Product[] = [];
  const seen = new Set<string>();
  const push = (product?: Product) => {
    if (!product || seen.has(product.id)) return;
    seen.add(product.id);
    mixed.push(product);
  };
  const cap = Math.max(needed * 2, products.length);
  for (let i = 0; mixed.length < cap && (i < qc.length || i < serp.length || i < rest.length); i += 1) {
    push(qc[i]);
    push(serp[i]);
    push(rest[i]);
  }
  return mixed.length > 0 ? mixed : products;
}

function emptyMeta(extra?: Partial<DiscoveryMeta>): DiscoveryMeta {
  return {
    merchants: [],
    usedDummyJson: false,
    usedLocal: false,
    usedAmazon: false,
    usedBigCommerce: false,
    usedQuickCommerce: false,
    usedWebSearch: false,
    openaiIntent: hasServerLlmKey(),
    quickCommerceConfigured: quickCommerceConfigured(),
    providersTried: [],
    extraRounds: 0,
    ...extra,
  };
}

/** Errors whose message matches this are a known, handled condition (e.g. the provider
 * is rate-limited) rather than an unexpected failure — logged distinctly and never
 * surfaced to the end user, who just sees fewer providers contributing results. */
function classifyProviderError(message: string): string | undefined {
  if (message === "rate_limited") return "rate_limited";
  if (message === "quota_exhausted") return "quota_exhausted";
  if (message === "timeout") return "timeout";
  return undefined;
}

async function runProvider(
  provider: ProductProvider,
  query: ProductSearchQuery
): Promise<ProviderResult> {
  const started = Date.now();
  if (!provider.enabled()) {
    return { id: provider.id, ok: true, products: [], elapsedMs: 0 };
  }
  const timeoutMs = provider.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS;
  try {
    const products = await Promise.race([
      provider.search(query),
      new Promise<Product[]>((_, reject) => {
        setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
    logger.info(
      { provider: provider.id, status: "success", collected: products.length, elapsedMs: Date.now() - started },
      "product provider finished"
    );
    return {
      id: provider.id,
      ok: true,
      products: Array.isArray(products) ? products : [],
      elapsedMs: Date.now() - started,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    const reason = classifyProviderError(message);
    if (reason === "rate_limited" || reason === "quota_exhausted") {
      logger.warn(
        { provider: provider.id, status: reason, elapsedMs: Date.now() - started },
        reason === "quota_exhausted"
          ? "product provider skipped — monthly quota spent, continuing with other providers"
          : "product provider skipped — rate limited, continuing with other providers"
      );
    } else {
      logger.warn(
        { provider: provider.id, status: "failed", error: message, elapsedMs: Date.now() - started },
        "product provider failed"
      );
    }
    return {
      id: provider.id,
      ok: false,
      products: [],
      error: message,
      reason,
      elapsedMs: Date.now() - started,
    };
  }
}

function applyResults(results: ProviderResult[], meta: DiscoveryMeta) {
  const products: Product[] = [];
  for (const result of results) {
    meta.providersTried.push(result.id);
    meta.merchants.push({
      origin: result.id,
      name: result.id,
      ok: result.ok,
      error: result.error,
      reason: result.reason,
    });
    if (result.id === "quickcommerce" && result.products.length) meta.usedQuickCommerce = true;
    if (result.id === "dummyjson" && result.products.length) meta.usedDummyJson = true;
    if (result.id === "amazon" && result.products.length) meta.usedAmazon = true;
    if (result.id === "bigcommerce" && result.products.length) meta.usedBigCommerce = true;
    if (result.id === "local" && result.products.length) meta.usedLocal = true;
    if (result.id === "websearch" && result.products.length) meta.usedWebSearch = true;
    products.push(...result.products);
  }
  return products;
}

function pipeline(
  raw: Product[],
  constraints: ConstraintSet,
  extraExclude: string[]
): Product[] {
  const normalized = raw.map(normalizeProduct);
  logger.info({ input: raw.length, valid: normalized.length }, "product normalization");

  const unique = deduplicateProducts(normalized);
  logger.info({ before: normalized.length, after: unique.length }, "product deduplication");

  const filtered = filterDiscoveredProducts(unique, constraints, extraExclude);
  if (filtered.length < unique.length) {
    logger.info(
      { input: unique.length, kept: filtered.length, dropped: unique.length - filtered.length },
      "product filtering"
    );
  }

  const ranked = rankDiscoveredProducts(filtered, constraints);
  logger.info({ input: filtered.length, selected: ranked.length }, "product ranking");
  return ranked;
}

/** Coalesce concurrent identical searches (e.g. duplicate UI calls, chat retries) into one
 * in-flight request instead of hitting providers — SearchAPI included — once per caller. */
const inFlight = new Map<string, Promise<{ products: Product[]; meta: DiscoveryMeta }>>();

export async function searchProductsFromProviders(input: {
  constraints: ConstraintSet;
  extraExclude?: string[];
}): Promise<{ products: Product[]; meta: DiscoveryMeta }> {
  const constraints = input.constraints;
  const queryText = catalogSearchQuery(constraints);
  const needed = shopCandidateLimit(constraints);
  const candidateTarget = Math.max(needed * 3, 20);
  const extraExclude = input.extraExclude ?? [];
  const key = cacheKey([
    queryText,
    constraints.maxPrice,
    constraints.brand,
    constraints.colors,
    constraints.excludedBrands,
    constraints.preferredMerchant,
    needed,
    constraints.sortBy,
    constraints.rawUtterance,
    "direct-merchant-v1",
    process.env.PRODUCT_DISCOVERY_MODE,
    scrapeProvider.enabled(),
    quickCommerceConfigured(),
    dummyJsonProvider.enabled(),
    amazonProvider.enabled(),
    bigCommerceProvider.enabled(),
    webSearchProvider.enabled(),
  ]);
  const cached = cacheGet<{ products: Product[]; meta: DiscoveryMeta }>(key);
  if (cached) return cached;

  const inFlightKey = `${key}::${extraExclude.join(",")}`;
  const pending = inFlight.get(inFlightKey);
  if (pending) return pending;

  const run = runDiscovery({ constraints, queryText, needed, candidateTarget, extraExclude, key });
  inFlight.set(inFlightKey, run);
  try {
    return await run;
  } finally {
    inFlight.delete(inFlightKey);
  }
}

async function runDiscovery(args: {
  constraints: ConstraintSet;
  queryText: string;
  needed: number;
  candidateTarget: number;
  extraExclude: string[];
  key: string;
}): Promise<{ products: Product[]; meta: DiscoveryMeta }> {
  const { constraints, queryText, needed, candidateTarget, extraExclude, key } = args;
  logger.info({ query: queryText, needed }, "product discovery started");

  const query: ProductSearchQuery = {
    query: queryText,
    constraints,
    limit: candidateTarget,
  };

  const meta = emptyMeta();
  const qcOn = quickCommerceConfigured();
  const serpOn = webSearchProvider.enabled();
  const primary = await Promise.all(
    liveProviders(qcOn, serpOn).map((provider) => runProvider(provider, query))
  );
  let collected = applyResults(primary, meta);
  let products = blendLiveSources(pipeline(collected, constraints, extraExclude), needed);

  if (products.length < needed) {
    meta.extraRounds += 1;
    const fillers = await Promise.all(fillProviders(qcOn).map((provider) => runProvider(provider, query)));
    collected = [...collected, ...applyResults(fillers, meta)];
    products = blendLiveSources(pipeline(collected, constraints, extraExclude), needed);
  }

  const lastResort = lastResortProviders(qcOn, serpOn);
  if (products.length < needed && lastResort.length > 0) {
    meta.extraRounds += 1;
    const fallback = await Promise.all(lastResort.map((provider) => runProvider(provider, query)));
    collected = [...collected, ...applyResults(fallback, meta)];
    products = blendLiveSources(pipeline(collected, constraints, extraExclude), needed);
  }

  logger.info(
    {
      query: queryText,
      needed,
      collected: collected.length,
      returned: products.length,
      providers: meta.providersTried,
      usedQuickCommerce: meta.usedQuickCommerce,
      usedWebSearch: meta.usedWebSearch,
    },
    "product discovery finished"
  );

  const result = { products, meta };
  const anyProviderFailed = meta.merchants.some((merchant) => !merchant.ok);
  const preferredMerchant = constraints.preferredMerchant?.toLowerCase();
  const missedPreferredMerchant =
    preferredMerchant &&
    !products.some((product) =>
      `${product.merchant ?? ""} ${product.ships_from ?? ""}`.toLowerCase().includes(preferredMerchant)
    );
  if (!anyProviderFailed && !missedPreferredMerchant) {
    cacheSet(key, result);
  }
  return result;
}
