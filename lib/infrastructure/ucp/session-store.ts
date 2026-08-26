import { getSessionStore, type KVStore } from "@/lib/infrastructure/store";
import type { StoredCheckout } from "@/lib/domain/checkout/types";

export function checkoutSessionStore(): KVStore<StoredCheckout> {
  return getSessionStore<StoredCheckout>();
}
