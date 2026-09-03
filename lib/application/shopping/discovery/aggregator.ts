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
import { quickCommerceProvider } from "@/lib/application/shopping/discovery/providers/quickcommerce";
import { scrapeProvider } from "@/lib/application/shopping/discovery/providers/scrape";
import { webSearchProvider } from "@/lib/application/shopping/discovery/providers/websearch";
import type {
  DiscoveryMeta,
  ProductProvider,
  ProductSearchQuery,
  ProviderResult,
} from "@/lib/application/shopping/discovery/types";

const SECONDARY: ProductProvider[] = [localCatalogProvider, scrapeProvider];

const DEFAULT_PROVIDER_TIMEOUT_MS = 8_000;

function liveProviders(qcOn: boolean): ProductProvider[] {
  if (qcOn) return [quickCommerceProvider];
  return [dummyJsonProvider, amazonProvider, bigCommerceProvider, webSearchProvider];
}

function fillProviders(qcOn: boolean): ProductProvider[] {
  if (qcOn) return [amazonProvider, bigCommerceProvider, webSearchProvider];
  return SECONDARY;
}

function lastResortProviders(qcOn: boolean): ProductProvider[] {
  if (qcOn) return [webSearchProvider];
  return SECONDARY;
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
    return {
      id: provider.id,
      ok: true,
      products: Array.isArray(products) ? products : [],
      elapsedMs: Date.now() - started,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    logger.warn({ provider: provider.id, error: message }, "product provider failed");
    return {
      id: provider.id,
      ok: false,
      products: [],
      error: message,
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
  const unique = deduplicateProducts(normalized);
  const filtered = filterDiscoveredProducts(unique, constraints, extraExclude);
  return rankDiscoveredProducts(filtered, constraints);
}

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
    needed,
    constraints.sortBy,
    constraints.rawUtterance,
    "qc-followup-v1",
    quickCommerceConfigured(),
    dummyJsonProvider.enabled(),
    amazonProvider.enabled(),
    bigCommerceProvider.enabled(),
    webSearchProvider.enabled(),
  ]);
  const cached = cacheGet<{ products: Product[]; meta: DiscoveryMeta }>(key);
  if (cached) return cached;

  const query: ProductSearchQuery = {
    query: queryText,
    constraints,
    limit: candidateTarget,
  };

  const meta = emptyMeta();
  const qcOn = quickCommerceConfigured();
  const primary = await Promise.all(liveProviders(qcOn).map((provider) => runProvider(provider, query)));
  let collected = applyResults(primary, meta);
  let products = pipeline(collected, constraints, extraExclude);

  if (products.length < needed) {
    meta.extraRounds += 1;
    const fillers = await Promise.all(fillProviders(qcOn).map((provider) => runProvider(provider, query)));
    collected = [...collected, ...applyResults(fillers, meta)];
    products = pipeline(collected, constraints, extraExclude);
  }

  if (products.length < needed) {
    meta.extraRounds += 1;
    const lastResort = await Promise.all(
      lastResortProviders(qcOn).map((provider) => runProvider(provider, query))
    );
    collected = [...collected, ...applyResults(lastResort, meta)];
    products = pipeline(collected, constraints, extraExclude);
  }

  logger.info(
    {
      query: queryText,
      needed,
      collected: collected.length,
      returned: products.length,
      providers: meta.providersTried,
      usedQuickCommerce: meta.usedQuickCommerce,
    },
    "product discovery finished"
  );

  const result = { products, meta };
  cacheSet(key, result);
  return result;
}
