import { Product } from "@/lib/catalog";
import { ConstraintSet } from "@/lib/agent/intent-parser";
import { bindProductsToIntent, intentFitScore } from "@/lib/agent/bind-intent";
import { catalogSearchQuery } from "@/lib/agent/search-query";
import { formatINR } from "@/lib/india";

export interface Candidate {
  product: Product;
  score: number;
  reasoning: string;
  tradeoff?: string;
}

export function selectCandidates(
  products: Product[],
  constraints: ConstraintSet,
  limit: number = 4
): Candidate[] {
  const query = catalogSearchQuery(constraints);
  const bound = bindProductsToIntent(
    products.filter((product) => product.stock > 0),
    constraints
  );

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
