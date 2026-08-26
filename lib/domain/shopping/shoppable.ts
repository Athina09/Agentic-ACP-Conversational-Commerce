import type { Candidate } from "@/lib/domain/shopping/candidates";
import { isPurchasable } from "@/lib/domain/product";

export function shoppableCandidates(candidates: Candidate[]): Candidate[] {
  const all = candidates.filter((row) => isPurchasable(row.product));
  const live = all.filter((row) => row.product.source === "quickcommerce");
  return live.length > 0 ? live : all;
}
