import type { Product } from "@/lib/domain/product";
import type { FittingProduct } from "@/lib/fitting-room/products";

function formatInr(amount: number): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `₹${Math.round(amount)}`;
  }
}

export function toFittingProduct(product: Product): FittingProduct {
  return {
    id: product.id,
    name: product.name,
    price: formatInr(product.price),
    priceValue: product.price,
    category: product.category,
    image: product.image_url,
    merchant: product.merchant,
    deeplink: product.deeplink,
  };
}
