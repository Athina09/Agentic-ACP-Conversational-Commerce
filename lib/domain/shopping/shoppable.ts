import type { Candidate } from "@/lib/domain/shopping/candidates";
import { isPurchasable } from "@/lib/domain/product";

export function shoppableCandidates(candidates: Candidate[]): Candidate[] {
  return candidates.filter((row) => isPurchasable(row.product));
}
