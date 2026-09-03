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
  elapsedMs: number;
};

export type DiscoveryMeta = {
  merchants: { origin: string; name: string; ok: boolean; error?: string }[];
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
