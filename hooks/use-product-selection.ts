"use client";

import { useState } from "react";
import type { SelectedProduct } from "@/components/product/types";
import { getDefaultVariants, type Product } from "@/lib/catalog";

export function useProductSelection() {
  const [selectedProduct, setSelectedProduct] = useState<SelectedProduct | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);

  function choose(product: Product) {
    setSelectedProduct({
      productId: product.id,
      product,
      selectedVariants: getDefaultVariants(product),
      quantity: 1,
    });
  }

  function deselect() {
    setSelectedProduct(null);
  }

  function updateVariant(type: string, value: string) {
    setSelectedProduct((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        selectedVariants: {
          ...prev.selectedVariants,
          [type]: value,
        },
      };
    });
  }

  function updateQuantity(qty: number) {
    setSelectedProduct((prev) => {
      if (!prev) return null;
      return { ...prev, quantity: qty };
    });
  }

  function reset() {
    setSelectedProduct(null);
    setDetailProduct(null);
  }

  return {
    selectedProduct,
    detailProduct,
    setDetailProduct,
    choose,
    deselect,
    updateVariant,
    updateQuantity,
    reset,
  };
}
