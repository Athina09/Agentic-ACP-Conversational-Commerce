import { Product } from "@/lib/catalog";
import { ConstraintSet } from "@/lib/agent/intent-parser";
import { keepRelevantProducts, intentFitScore } from "@/lib/agent/bind-intent";
import { catalogSearchQuery } from "@/lib/agent/search-query";
import { arrivesBy } from "@/lib/agent/delivery";
import { formatINR } from "@/lib/india";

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
}

export function selectCandidates(
  products: Product[],
  constraints: ConstraintSet,
  limit: number = 4
): Candidate[] {
  const query = catalogSearchQuery(constraints);
  const relevant = keepRelevantProducts(products, constraints);
  const storeHits = constraints.preferredMerchant
    ? relevant.filter((product) =>
        `${product.merchant ?? ""} ${product.ships_from ?? ""}`
          .toLowerCase()
          .includes(constraints.preferredMerchant!.toLowerCase())
      )
    : [];
  const bound = storeHits.length > 0 ? storeHits : relevant;
  if (bound.length === 0) return [];

  const candidates: Candidate[] = bound.map((product) => {
    let score = 10 + intentFitScore(product, constraints);
    const reasoningParts: string[] = [`Matches “${query}”`];
    const tradeoffParts: string[] = [];

    if (constraints.brand) reasoningParts.push(constraints.brand);
    if (constraints.productNoun) reasoningParts.push(constraints.productNoun);

    if (constraints.maxPrice !== undefined && constraints.maxPrice > 0) {
      if (product.price <= constraints.maxPrice) {
        score += 18;
        reasoningParts.push(`Within ${formatINR(constraints.maxPrice)}`);
      } else {
        const delta = product.price - constraints.maxPrice;
        score -= Math.min(40, Math.floor(delta / 80));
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

    if (product.source === "quickcommerce") {
      score += 16;
      reasoningParts.push(product.merchant ? `Live on ${product.merchant}` : "Live listing");
    }

    if (constraints.preferredMerchant) {
      const store = `${product.merchant ?? ""} ${product.ships_from ?? ""}`.toLowerCase();
      if (store.includes(constraints.preferredMerchant.toLowerCase())) {
        score += 28;
        reasoningParts.push(constraints.preferredMerchant);
      } else {
        score -= 18;
      }
    }

    if (constraints.deliverBy) {
      const by = new Date(`${constraints.deliverBy}T00:00:00`);
      if (arrivesBy(product, by)) {
        score += 24;
        reasoningParts.push(`By ${product.eta || constraints.deliverBy}`);
      } else {
        score -= 16;
        tradeoffParts.push("Arrives after you asked");
      }
    } else if (constraints.maxDeliveryDays) {
      if (product.delivery_days <= constraints.maxDeliveryDays) {
        score += 22;
        reasoningParts.push("Faster delivery");
      } else {
        score -= 12;
        tradeoffParts.push("Slower than you asked");
      }
    }

    if (product.eta) {
      score += 6;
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
  return candidates.slice(0, limit);
}
