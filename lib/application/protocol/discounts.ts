import { getProductById, getLocalProducts } from "@/lib/infrastructure/persistence/catalog";
import type { Product } from "@/lib/domain/product";

export type MerchantDiscount = {
  productId: string;
  category?: string;
  label: string;
  amount: number;
};

function fromListing(product: Product): MerchantDiscount | null {
  if (product.stock <= 0 || product.price <= 0 || product.mrp <= product.price) {
    return null;
  }
  return {
    productId: product.id,
    category: product.category,
    label: "Merchant listing offer",
    amount: Math.round((product.mrp - product.price) * 100),
  };
}

export function getDiscounts(input: { productId?: string; category?: string; productIds?: string[] }) {
  const seen = new Set<string>();
  const discounts: MerchantDiscount[] = [];

  const push = (product: Product | undefined) => {
    if (!product || seen.has(product.id)) return;
    const discount = fromListing(product);
    if (!discount) return;
    seen.add(product.id);
    discounts.push(discount);
  };

  if (input.productId) push(getProductById(input.productId));
  for (const id of input.productIds ?? []) push(getProductById(id));

  if (input.category) {
    for (const product of getLocalProducts()) {
      if (product.category === input.category) push(product);
    }
  }

  return discounts;
}
