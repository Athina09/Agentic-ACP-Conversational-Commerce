import type { FittingProduct } from "@/lib/fitting-room/products";

const KEY = "acp-fitting-rack-pins";

export function readRackPins(): FittingProduct[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as FittingProduct[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function pinToFittingRack(product: FittingProduct): FittingProduct[] {
  const existing = readRackPins().filter((row) => row.id !== product.id);
  const next = [product, ...existing].slice(0, 24);
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  return next;
}
