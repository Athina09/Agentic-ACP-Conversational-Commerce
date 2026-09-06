import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { Product } from "@/lib/domain/product";

export type ProductSearchQuery = {
  query: string;
  constraints: ConstraintSet;
  limit?: number;
};

export interface ProductProvider {
  id: string;
  enabled(): boolean;
  /** Per-provider deadline; aggregator uses this instead of a global 8s cap. */
  timeoutMs?: number;
  search(query: ProductSearchQuery): Promise<Product[]>;
}

export type ProviderResult = {
  id: string;
  ok: boolean;
  products: Product[];
  error?: string;
  /** Machine-readable failure reason (e.g. "rate_limited") for logging/meta, distinct from the
   * raw error message so callers can branch without string-matching internal error text. */
  reason?: string;
  elapsedMs: number;
};

export type DiscoveryMeta = {
  merchants: { origin: string; name: string; ok: boolean; error?: string; reason?: string }[];
  usedDummyJson: boolean;
  usedLocal: boolean;
  usedAmazon: boolean;
  usedBigCommerce: boolean;
  usedQuickCommerce: boolean;
  usedWebSearch?: boolean;
  openaiIntent: boolean;
  quickCommerceConfigured: boolean;
  platformRestricted?: boolean;
  platformNote?: string;
  providersTried: string[];
  extraRounds: number;
};
