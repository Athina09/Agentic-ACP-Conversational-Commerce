import type { Product } from "@/lib/domain/product";
import { isPurchasable } from "@/lib/domain/product";
import { keepRelevantProducts, intentFitScore } from "@/lib/domain/shopping/bind-intent";
import { catalogSearchQuery } from "@/lib/domain/shopping/search-query";
import { arrivesBy } from "@/lib/domain/shopping/delivery";
import { formatINR } from "@/lib/domain/market";
import { budgetCeiling, priceFitScore, type ConstraintSet } from "@/lib/domain/shopping/intent";
import { getScoringConfig } from "@/lib/domain/shopping/scoring-config";

export interface Candidate {
  product: Product;
  score: number;
  reasoning: string;
  tradeoff?: string;
  pros?: string[];
  cons?: string[];
  suitScore?: number;
  suitWhy?: string;
  suitsYou?: boolean;
  merchantDiscount?: { label: string; amount: number };
}

export const MAX_SHOP_CANDIDATES = 8;
export const HARD_CAP_SHOP_CANDIDATES = 12;

export function shopCandidateLimit(constraints?: { requestedCount?: number; sortBy?: string }): number {
  const requested = constraints?.requestedCount;
  if (typeof requested === "number" && Number.isFinite(requested) && requested > 0) {
    return Math.min(HARD_CAP_SHOP_CANDIDATES, Math.max(1, Math.round(requested)));
  }
  if (constraints?.sortBy === "best" || constraints?.sortBy === "rating") {
    return 8;
  }
  return MAX_SHOP_CANDIDATES;
}

export function selectCandidates(
  products: Product[],
  constraints: ConstraintSet,
  limit: number = 4
): Candidate[] {
  const query = catalogSearchQuery(constraints);
  const relevant = keepRelevantProducts(products.filter(isPurchasable), constraints);
  const storeHits = constraints.preferredMerchant
    ? relevant.filter((product) =>
        `${product.merchant ?? ""} ${product.ships_from ?? ""}`
          .toLowerCase()
          .includes(constraints.preferredMerchant!.toLowerCase())
      )
    : [];
  const bound = storeHits.length > 0 ? storeHits : relevant;
  if (bound.length === 0) return [];

  const cfg = getScoringConfig().candidateScore;
  const candidates: Candidate[] = bound.map((product) => {
    let score = cfg.base + intentFitScore(product, constraints);
    const reasoningParts: string[] = [`Matches “${query}”`];
    const tradeoffParts: string[] = [];

    if (constraints.brand) reasoningParts.push(constraints.brand);
    if (constraints.productNoun) reasoningParts.push(constraints.productNoun);
    if (constraints.colors?.length) {
      const blob = `${product.name} ${product.description}`.toLowerCase();
      if (constraints.colors.some((color) => blob.includes(color))) {
        score += 10;
        reasoningParts.push(constraints.colors.join("/"));
      }
    }

    if (constraints.styles?.length) {
      const blob = `${product.name} ${product.description}`.toLowerCase();
      if (constraints.styles.some((style) => blob.includes(style))) {
        score += 10;
        reasoningParts.push(constraints.styles.join("/"));
      }
    }

    if (constraints.maxPrice !== undefined && constraints.maxPrice > 0) {
      const fit = priceFitScore(product.price, constraints);
      score += fit;
      const ceiling = budgetCeiling(constraints) ?? constraints.maxPrice;
      if (constraints.priceIntent === "around") {
        const dist = Math.abs(product.price - constraints.maxPrice) / constraints.maxPrice;
        if (dist <= 0.25) reasoningParts.push(`Near your ${formatINR(constraints.maxPrice)} brief`);
        else if (product.price < constraints.maxPrice * 0.4) {
          tradeoffParts.push(`Much cheaper than the ${formatINR(constraints.maxPrice)} you asked`);
        } else if (product.price > ceiling) {
          tradeoffParts.push(
            `Exceeds budget of ${formatINR(constraints.maxPrice)} by ${formatINR(product.price - constraints.maxPrice)}`
          );
        }
      } else if (product.price <= constraints.maxPrice) {
        reasoningParts.push(`Within ${formatINR(constraints.maxPrice)}`);
      } else {
        const delta = product.price - constraints.maxPrice;
        tradeoffParts.push(
          `Exceeds budget of ${formatINR(constraints.maxPrice)} by ${formatINR(delta)}`
        );
      }
    } else {
      reasoningParts.push(`${formatINR(product.price)} GST included`);
    }

    if (constraints.occasion && product.occasion_tags.includes(constraints.occasion)) {
      reasoningParts.push(constraints.occasion);
    }

    const platformName = product.merchant || product.ships_from;
    if (product.source === "quickcommerce") {
      score += Math.round(cfg.quickCommerceBonus / 4);
      reasoningParts.push(platformName ? `Available on ${platformName}` : "Live listing");
    } else if (product.source && product.source !== "local") {
      score += 4;
      reasoningParts.push(platformName ? `Available on ${platformName}` : `From ${product.source}`);
    } else if (platformName) {
      reasoningParts.push(`Available on ${platformName}`);
    }

    if (constraints.preferredMerchant) {
      const store = `${product.merchant ?? ""} ${product.ships_from ?? ""}`.toLowerCase();
      if (store.includes(constraints.preferredMerchant.toLowerCase())) {
        score += cfg.preferredMerchantMatch;
        reasoningParts.push(constraints.preferredMerchant);
      } else {
        score += cfg.preferredMerchantMiss;
      }
    }

    if (constraints.deliverBy) {
      const by = new Date(`${constraints.deliverBy}T00:00:00`);
      if (arrivesBy(product, by)) {
        score += cfg.deliveryOnTime;
        reasoningParts.push(`By ${product.eta || constraints.deliverBy}`);
      } else {
        score += cfg.deliveryLate;
        tradeoffParts.push("Arrives after you asked");
      }
    } else if (constraints.maxDeliveryDays) {
      if (product.delivery_days <= constraints.maxDeliveryDays) {
        score += cfg.deliveryFast;
        reasoningParts.push("Faster delivery");
      } else {
        score += cfg.deliverySlow;
        tradeoffParts.push("Slower than you asked");
      }
    }

    if (product.eta) {
      score += cfg.hasEta;
      reasoningParts.push(`Get it in ${product.eta}`);
    }

    score += Math.round(product.rating * 2);

    return {
      product,
      score,
      reasoning: reasoningParts.join(" · "),
      tradeoff: tradeoffParts.length > 0 ? tradeoffParts.join("; ") : undefined,
    };
  });

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.product.review_count - a.product.review_count;
  });
  return blendLiveCandidates(candidates, limit);
}

function blendLiveCandidates(candidates: Candidate[], limit: number): Candidate[] {
  const qc = candidates.filter((row) => row.product.source === "quickcommerce");
  const serp = candidates.filter((row) => row.product.source === "websearch");
  if (qc.length === 0 || serp.length === 0) return candidates.slice(0, limit);
  const rest = candidates.filter(
    (row) => row.product.source !== "quickcommerce" && row.product.source !== "websearch"
  );
  const mixed: Candidate[] = [];
  const seen = new Set<string>();
  const push = (row?: Candidate) => {
    if (!row || seen.has(row.product.id)) return;
    seen.add(row.product.id);
    mixed.push(row);
  };
  for (let i = 0; mixed.length < limit && (i < qc.length || i < serp.length || i < rest.length); i += 1) {
    push(qc[i]);
    push(serp[i]);
    push(rest[i]);
  }
  return mixed.length > 0 ? mixed : candidates.slice(0, limit);
}
