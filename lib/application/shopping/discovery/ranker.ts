import type { Product } from "@/lib/domain/product";
import { intentFitScore } from "@/lib/domain/shopping/bind-intent";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { shopCandidateLimit } from "@/lib/domain/shopping/candidates";

const PERSONA_BOOST: Record<string, (product: Product, constraints: ConstraintSet) => number> = {
  college: (product) =>
    /college|casual|sneaker|campus/i.test(`${product.name} ${product.description}`) ? 8 : 0,
  work: (product, constraints) =>
    /office|formal|coding|professional|ultrabook/i.test(
      `${product.name} ${product.description} ${constraints.useCase ?? ""}`
    )
      ? 10
      : 0,
  budget: (product, constraints) => {
    if (!constraints.maxPrice) return 0;
    return product.price <= constraints.maxPrice * 0.75 ? 8 : 0;
  },
  premium: (product, constraints) => {
    if (!constraints.maxPrice) return product.price > 4000 ? 6 : 0;
    return product.price >= constraints.maxPrice * 0.7 ? 8 : 0;
  },
  casual: (product) => (/casual|everyday/i.test(`${product.name} ${product.occasion_tags.join(" ")}`) ? 6 : 0),
  gifting: (product) => (product.rating >= 4.3 ? 6 : 0),
};

export function rankDiscoveredProducts(
  products: Product[],
  constraints: ConstraintSet
): Product[] {
  const persona = constraints.persona;
  const scored = products.map((product) => {
    let score = intentFitScore(product, constraints);
    score += Math.round((product.rating || 0) * 4);
    score += Math.min(12, Math.round((product.review_count || 0) / 200));
    if (constraints.brands?.some((brand) =>
      `${product.brand ?? ""} ${product.name}`.toLowerCase().includes(brand.toLowerCase())
    )) {
      score += 16;
    }
    if (persona && PERSONA_BOOST[persona]) score += PERSONA_BOOST[persona](product, constraints);
    if (constraints.similarTo?.name) {
      const needle = constraints.similarTo.name.toLowerCase().split(/\s+/).slice(0, 4);
      const hay = product.name.toLowerCase();
      score += needle.filter((token) => token.length > 3 && hay.includes(token)).length * 6;
    }
    if (constraints.sortBy === "price_low") score += Math.round(10_000 / Math.max(product.price, 1));
    if (constraints.sortBy === "price_high") score += Math.round(product.price / 200);
    if (constraints.sortBy === "rating") score += Math.round(product.rating * 12);
    return { product, score };
  });

  scored.sort((a, b) => b.score - a.score || b.product.review_count - a.product.review_count);
  const limit = Math.max(shopCandidateLimit(constraints) * 4, 24);
  const top = scored.slice(0, Math.min(products.length, limit)).map((row) => row.product);
  return diversifyByMerchant(top);
}

/**
 * Round-robin the ranked list by merchant so one store (usually Amazon/Flipkart
 * from the Shopping feed) can't fill the whole page — the #1 pick stays put, then
 * no merchant gets its next slot until the others have had one.
 */
function diversifyByMerchant(products: Product[]): Product[] {
  if (products.length <= 3) return products;
  const queues = new Map<string, Product[]>();
  for (const product of products) {
    const key = (product.merchant || product.ships_from || product.source || "?").toLowerCase();
    const queue = queues.get(key) ?? [];
    queue.push(product);
    queues.set(key, queue);
  }
  if (queues.size <= 1) return products;
  const out: Product[] = [];
  const lists = [...queues.values()];
  while (out.length < products.length) {
    let moved = false;
    for (const list of lists) {
      const next = list.shift();
      if (next) {
        out.push(next);
        moved = true;
      }
    }
    if (!moved) break;
  }
  // keep the original top pick first
  if (out[0] !== products[0]) {
    const idx = out.indexOf(products[0]);
    if (idx > 0) {
      out.splice(idx, 1);
      out.unshift(products[0]);
    }
  }
  return out;
}
