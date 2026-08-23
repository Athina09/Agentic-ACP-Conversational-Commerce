import { Product } from "@/lib/catalog";
import { ConstraintSet } from "@/lib/agent/intent-parser";
import { formatINR } from "@/lib/india";

export interface Candidate {
  product: Product;
  score: number;
  reasoning: string;
  tradeoff?: string;
}

/**
 * Filters out unpurchasable items (out of stock), ranks remaining catalogue items
 * by fit against the constraint set, and returns top candidates with reasoning and tradeoffs.
 */
export function selectCandidates(
  products: Product[],
  constraints: ConstraintSet,
  limit: number = 4
): Candidate[] {
  // 1. Filter out unpurchasable items (out of stock)
  const availableProducts = products.filter((p) => p.stock > 0);

  // 2. Rank remaining products based on constraint match
  const candidates: Candidate[] = availableProducts.map((product) => {
    let score = 50; // Baseline starting score for available products
    const reasoningParts: string[] = [];
    const tradeoffParts: string[] = [];

    // Category match
    if (constraints.category) {
      if (product.category.toLowerCase() === constraints.category.toLowerCase()) {
        score += 30;
        reasoningParts.push(`Matches category '${product.category}'`);
      } else {
        score -= 20;
      }
    }

    // Occasion match
    if (constraints.occasion) {
      const matchTag = product.occasion_tags.find((tag) => {
        const t = tag.toLowerCase();
        const o = constraints.occasion!.toLowerCase();
        return t === o || t.includes(o) || o.includes(t);
      });
      if (matchTag) {
        score += 25;
        reasoningParts.push(`Ideal for ${matchTag}`);
      } else {
        score -= 10;
      }
    }

    // Compatibility / Feature match (e.g. waterproof, packable, leather)
    if (constraints.compatibility && constraints.compatibility.length > 0) {
      let matches = 0;
      const textToSearch = `${product.name} ${product.description} ${product.occasion_tags.join(" ")}`.toLowerCase();
      for (const req of constraints.compatibility) {
        const cleanReq = req.replace(/-/g, " ").toLowerCase();
        if (textToSearch.includes(cleanReq)) {
          matches++;
          reasoningParts.push(`Features ${req}`);
        }
      }
      score += matches * 15;
    }

    // Budget match
    if (constraints.maxPrice !== undefined && constraints.maxPrice > 0) {
      if (product.price <= constraints.maxPrice) {
        score += 20;
        reasoningParts.push(`Within budget at ${formatINR(product.price)}`);
      } else {
        const delta = product.price - constraints.maxPrice;
        score -= Math.min(30, Math.floor(delta / 100));
        tradeoffParts.push(
          `Exceeds budget of ${formatINR(constraints.maxPrice)} by ${formatINR(delta)}`
        );
      }
    } else {
      reasoningParts.push(`Priced at ${formatINR(product.price)} (GST included)`);
    }

    // Delivery urgency match
    if (constraints.maxDeliveryDays !== undefined) {
      if (product.delivery_days <= constraints.maxDeliveryDays) {
        score += 15;
        reasoningParts.push(
          product.delivery_days <= 1
            ? "Tomorrow delivery to most metros"
            : `Delivery in ${product.delivery_days} days across India`
        );
      } else {
        score -= 10;
        tradeoffParts.push(
          `Delivery takes ${product.delivery_days} days (longer than ${constraints.maxDeliveryDays} days)`
        );
      }
    }

    if (product.cod) {
      reasoningParts.push("COD available");
    }

    if (product.source === "dummyjson" || product.source === "quickcommerce") {
      score += 12;
      reasoningParts.push("Live merchant photo");
    }

    if (product.source !== "quickcommerce" && product.stock > 0 && product.stock <= 8) {
      tradeoffParts.push(`Only ${product.stock} left`);
    }

    // Fallback reasoning if no specific points matched
    if (reasoningParts.length === 0) {
      reasoningParts.push(`${product.name} matches search criteria`);
    }

    const reasoning = `${product.name}: ${reasoningParts.join(", ")}.`;
    const tradeoff = tradeoffParts.length > 0 ? tradeoffParts.join("; ") : undefined;

    return {
      product,
      score,
      reasoning,
      tradeoff,
    };
  });

  // 3. Sort candidates by fit score descending
  candidates.sort((a, b) => b.score - a.score);

  // 4. Return top candidates up to limit
  return candidates.slice(0, limit);
}
