import type { StoredCheckout } from "@/lib/domain/checkout/types";

type GlobalUcp = typeof globalThis & {
  __ucpSessions?: Map<string, StoredCheckout>;
};

export function checkoutSessionStore() {
  const g = globalThis as GlobalUcp;
  if (!g.__ucpSessions) {
    g.__ucpSessions = new Map();
  }
  return g.__ucpSessions;
}
