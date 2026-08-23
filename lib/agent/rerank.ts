import type { ConstraintSet } from "@/lib/agent/intent-parser";
import type { Product } from "@/lib/catalog";

/**
 * Second-pass ACP bind: drop catalog rows that do not satisfy the buyer's sentence.
 */
export async function rerankToIntent(
  products: Product[],
  constraints: ConstraintSet
): Promise<Product[]> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || products.length < 2) return products;

  const catalog = products.slice(0, 16).map((product) => ({
    id: product.id,
    name: product.name,
    brand: product.merchant,
    price: product.price,
  }));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-3.5-turbo",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a careful Indian shopkeeper ranking catalog rows. Order best first for the shopper's request. Keep every product that is the same item type. Drop only clearly wrong types (sports shoes for a formal interview, a saree when they asked milk). Do not drop a cheaper valid option.",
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
      }),
    });
    if (!res.ok) return products;
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) return products;
    const parsed = JSON.parse(content) as { ids?: unknown };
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
  } finally {
    clearTimeout(timer);
  }
}
