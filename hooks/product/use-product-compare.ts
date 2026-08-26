"use client";

import { useState } from "react";
import type { Product } from "@/lib/domain/product";

export const COMPARE_LIMIT = 3;

export function useProductCompare(limit = COMPARE_LIMIT) {
  const [comparedProducts, setComparedProducts] = useState<Product[]>([]);
  const [isCompareOpen, setIsCompareOpen] = useState(false);

  function toggle(product: Product) {
    const exists = comparedProducts.some((item) => item.id === product.id);
    if (exists) {
      setComparedProducts((prev) => prev.filter((item) => item.id !== product.id));
      return;
    }
    if (comparedProducts.length >= limit) {
      setIsCompareOpen(true);
      return;
    }
    const next = [...comparedProducts, product];
    setComparedProducts(next);
    if (next.length >= 2) setIsCompareOpen(true);
  }

  function openWith(products: Product[]) {
    setComparedProducts(products);
    setIsCompareOpen(true);
  }

  function remove(productId: string) {
    setComparedProducts((prev) => prev.filter((item) => item.id !== productId));
  }

  function clear() {
    setComparedProducts([]);
    setIsCompareOpen(false);
  }

  function reset() {
    setComparedProducts([]);
    setIsCompareOpen(false);
  }

  return {
    comparedProducts,
    comparedIds: comparedProducts.map((product) => product.id),
    isCompareOpen,
    setIsCompareOpen,
    toggle,
    openWith,
    remove,
    clear,
    reset,
  };
}
