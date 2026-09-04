import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import { selectCandidates, shopCandidateLimit, type Candidate } from "@/lib/domain/shopping/candidates";
import { arrivesBy, parseDeliverByDate } from "@/lib/domain/shopping/delivery";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { ShopperTaste } from "@/lib/domain/shopping/taste";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import type { Product } from "@/lib/domain/product";
import { isPurchasable } from "@/lib/domain/product";
import { extractSearchQuery } from "@/lib/domain/shopping/search-query";
import { isShopFollowUp, looksLikeHistoryAsk, widensShopSearch } from "@/lib/domain/chat/history";

export function applyCatalogQueryOverride(
  constraints: ConstraintSet,
  utterance: string,
  catalogQuery?: string,
  previous?: ConstraintSet
) {
  const isNewProduct = Boolean(
    (constraints.productNoun && previous?.productNoun && constraints.productNoun !== previous.productNoun) ||
      (constraints.category && previous?.category && constraints.category !== previous.category) ||
      (constraints.searchQuery &&
        constraints.searchQuery.trim().length >= 3 &&
        !/recommend|something|style/i.test(constraints.searchQuery) &&
        !widensShopSearch(utterance) &&
        previous?.searchQuery &&
        !constraints.searchQuery.toLowerCase().includes(previous.searchQuery.toLowerCase()))
  );

  if (isNewProduct) {
    return constraints;
  }

  if (
    catalogQuery?.trim() &&
    (isShopFollowUp(utterance) ||
      looksLikeHistoryAsk(utterance) ||
      !constraints.searchQuery ||
      constraints.searchQuery.trim().length < 3 ||
      /recommend|something/i.test(constraints.searchQuery))
  ) {
    // catalogAsk hands back a raw human phrase ("milk from blinkit show me").
    // Reduce it to catalog keywords before it becomes the upstream `q=` — the
    // Quick Commerce search is keyword-based and chokes (6s+ → timeout) on the
    // full sentence, where "milk" answers in ~3s. Keep the raw form only if
    // cleaning empties it (e.g. "faster from blinkit").
    const cleanCatalogQuery = extractSearchQuery(catalogQuery).trim() || catalogQuery.trim();
    constraints.searchQuery = widensShopSearch(utterance)
      ? cleanCatalogQuery
      : (previous?.searchQuery?.trim() || cleanCatalogQuery);
    if (previous?.productNoun && !constraints.productNoun) constraints.productNoun = previous.productNoun;
    if (previous?.category && !constraints.category) constraints.category = previous.category;
    if (previous?.audience && !constraints.audience) constraints.audience = previous.audience;
    if (widensShopSearch(utterance)) constraints.brand = undefined;
  }
  return constraints;
}

export function pickLivePool(products: Product[], constraints: ConstraintSet) {
  const purchasable = products.filter(isPurchasable);
  const bound = keepRelevantProducts(purchasable, constraints);
  const storeHits = constraints.preferredMerchant
    ? (bound.length > 0 ? bound : purchasable).filter((product) =>
        `${product.merchant ?? ""} ${product.ships_from ?? ""}`
          .toLowerCase()
          .includes(constraints.preferredMerchant!.toLowerCase())
      )
    : [];
  if (storeHits.length > 0) return storeHits;
  return bound;
}

export function filterByDelivery(live: Product[], utterance: string, constraints: ConstraintSet) {
  const deliverBy = constraints.deliverBy
    ? new Date(`${constraints.deliverBy}T00:00:00`)
    : parseDeliverByDate(utterance);
  const tight = deliverBy
    ? live.filter((product) => arrivesBy(product, deliverBy))
    : constraints.maxDeliveryDays
      ? live.filter((product) => product.delivery_days <= constraints.maxDeliveryDays!)
      : live;
  return tight.length > 0 ? tight : live;
}

export function rankForUtterance(
  live: Product[],
  constraints: ConstraintSet,
  utterance: string,
  previous?: ConstraintSet
): { candidates: Candidate[]; cheapestFloor: boolean | 0 | undefined } {
  const cheaperAsk = /\b(cheaper|sasta|lower)\b/i.test(utterance);
  const limit = shopCandidateLimit(constraints);
  const poolLimit = live.length > 0 ? Math.min(Math.max(limit * 4, 8), live.length) : limit;
  let candidates = selectCandidates(live, constraints, poolLimit);
  const cheapestFloor =
    cheaperAsk &&
    candidates.length > 0 &&
    previous?.maxPrice != null &&
    candidates.every((row) => row.product.price >= (constraints.maxPrice ?? 0));

  if (cheapestFloor) {
    candidates = [...candidates]
      .sort((a, b) => a.product.price - b.product.price)
      .map((candidate) => ({ ...candidate, tradeoff: undefined }));
  }

  return { candidates, cheapestFloor };
}

export function mergeTasteFromMemory(taste: ShopperTaste, memory?: DiscoverMemory) {
  if (!memory) return taste;
  if (memory.typicalBudget) taste.typicalBudget = memory.typicalBudget;
  if (memory.brands?.length) taste.brands = Array.from(new Set([...memory.brands, ...taste.brands]));
  if (memory.likesValue) taste.likesValue = true;
  if (memory.likesSpeed) taste.likesSpeed = true;
  if (memory.wantsEveryday) taste.wantsEveryday = true;
  if (memory.occasions?.length) {
    taste.occasions = Array.from(new Set([...memory.occasions, ...taste.occasions]));
  }
  if (memory.nouns?.length) {
    taste.nouns = Array.from(new Set([...memory.nouns, ...taste.nouns]));
  }
  if (memory.pastChats?.length) {
    taste.pastChats = Array.from(new Set([...memory.pastChats, ...taste.pastChats])).slice(0, 12);
  }
  if (memory.colors?.length) {
    taste.colors = Array.from(new Set([...memory.colors, ...taste.colors]));
  }
  if (memory.sizes?.length) {
    taste.sizes = Array.from(new Set([...memory.sizes, ...taste.sizes]));
  }
  if (memory.excludedBrands?.length) {
    taste.dislikes = Array.from(new Set([...memory.excludedBrands, ...taste.dislikes]));
  }
  if (memory.styles?.length) {
    taste.styles = Array.from(new Set([...memory.styles, ...taste.styles]));
  }
  if (memory.language) taste.language = memory.language;
  return taste;
}
