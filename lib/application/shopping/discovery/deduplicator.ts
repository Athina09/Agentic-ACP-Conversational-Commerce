import type { Product } from "@/lib/domain/product";

function compactName(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|and|with|for|men|women|mens|womens|unisex)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function identityKeys(product: Product): string[] {
  const keys: string[] = [];
  if (product.deeplink) keys.push(`url:${product.deeplink.toLowerCase()}`);
  if (product.productUrl && product.productUrl !== product.deeplink) {
    keys.push(`url:${product.productUrl.toLowerCase()}`);
  }
  if (product.id) keys.push(`id:${product.id.toLowerCase()}`);
  const brandName = compactName(`${product.brand ?? ""} ${product.name}`);
  if (brandName.length >= 8) keys.push(`bn:${brandName}`);
  return keys;
}

function variantKey(product: Product) {
  const size = product.size || product.variants?.find((row) => row.type === "size")?.options[0];
  const color = product.color || product.variants?.find((row) => row.type === "color")?.options[0];
  return `${size ?? ""}|${color ?? ""}`.toLowerCase();
}

/** Collapse identical listings; keep genuinely different size/color variants. */
export function deduplicateProducts(products: Product[]): Product[] {
  const seen = new Map<string, Product>();
  const out: Product[] = [];

  for (const product of products) {
    const variant = variantKey(product);
    const keys = identityKeys(product);
    const hit = keys.find((key) => seen.has(`${key}::${variant}`) || seen.has(key));
    if (hit) {
      const existing = seen.get(`${hit}::${variant}`) ?? seen.get(hit);
      if (existing && variant && variant !== variantKey(existing)) {
        out.push(product);
        for (const key of keys) seen.set(`${key}::${variant}`, product);
        continue;
      }
      continue;
    }
    out.push(product);
    for (const key of keys) {
      seen.set(key, product);
      seen.set(`${key}::${variant}`, product);
    }
  }
  return out;
}
