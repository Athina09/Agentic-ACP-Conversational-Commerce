import type { Product } from "@/lib/domain/product";

export function normalizeProduct(product: Product): Product {
  const deeplink = product.deeplink?.trim() || product.productUrl?.trim() || undefined;
  const availability =
    product.availability ||
    (product.stock > 0 ? "in_stock" : "out_of_stock");
  return {
    ...product,
    name: product.name.trim(),
    brand: product.brand?.trim() || undefined,
    deeplink,
    productUrl: deeplink,
    availability,
    image_url: product.image_url || "",
    occasion_tags: product.occasion_tags ?? [],
    variants: product.variants ?? [],
    mrp: product.mrp > 0 ? product.mrp : product.price,
  };
}
