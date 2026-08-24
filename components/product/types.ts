import type { Product } from "@/lib/catalog";

export interface SelectedProduct {
  productId: string;
  product: Product;
  selectedVariants: Record<string, string>;
  quantity: number;
}
