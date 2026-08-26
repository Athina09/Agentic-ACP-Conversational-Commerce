import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { Product } from "@/lib/domain/product";
import { completeChat, stripJsonFences } from "@/lib/infrastructure/llm/client";
import { resolveApiKey } from "@/lib/infrastructure/llm/keys";

/**
 * Second-pass ACP bind: drop catalog rows that do not satisfy the buyer's sentence.
 */
export async function rerankToIntent(
  products: Product[],
  constraints: ConstraintSet
): Promise<Product[]> {
  const apiKey = resolveApiKey();
  if (!apiKey || products.length < 2) return products;

  const catalog = products.slice(0, 16).map((product) => ({
    id: product.id,
    name: product.name,
    brand: product.merchant,
    price: product.price,
  }));

  try {
    const content = await completeChat({
      apiKey,
      timeoutMs: 4000,
      json: true,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "You are a careful Indian shopkeeper ranking catalog rows. Order best first for the shopper's request. If they named a spend (for/around ₹X), put items nearest that amount first — not the cheapest. Keep every product that is the same item type. Drop only clearly wrong types (sports shoes for a formal interview, a saree when they asked milk).",
        },
        {
          role: "user",
          content: JSON.stringify({
            request: constraints.rawUtterance,
            searchQuery: constraints.searchQuery,
            brand: constraints.brand ?? null,
            productNoun: constraints.productNoun ?? null,
            maxPrice: constraints.maxPrice ?? null,
            catalog,
          }),
        },
        {
          role: "user",
          content:
            'Return JSON {"ids":["..."]} — matching product ids, best first, max 8. Empty array if none match.',
        },
      ],
    });
    if (!content) return products;
    const parsed = JSON.parse(stripJsonFences(content)) as { ids?: unknown };
    const ids = Array.isArray(parsed.ids)
      ? parsed.ids.filter((id): id is string => typeof id === "string")
      : [];
    if (ids.length === 0) return products;
    const byId = new Map(products.map((product) => [product.id, product]));
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((product): product is Product => Boolean(product));
    if (ordered.length === 0) return products;
    const seen = new Set(ordered.map((product) => product.id));
    return [...ordered, ...products.filter((product) => !seen.has(product.id))];
  } catch {
    return products;
  }
}
