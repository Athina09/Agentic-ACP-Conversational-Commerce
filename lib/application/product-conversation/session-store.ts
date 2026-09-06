/**
 * Persistence for `ProductSearchSession` — reuses the project session store
 * (in-memory in dev, Upstash Redis when configured), exactly like checkout
 * sessions. Sessions expire so stale interviews cannot leak into new ones.
 */

import { getSessionStore, type KVStore } from "@/lib/infrastructure/store";
import type { ProductSearchSession } from "@/lib/domain/product-conversation/types";

const TTL_MS = 30 * 60_000;
const PREFIX = "pconv:";

export function conversationSessionStore(): KVStore<ProductSearchSession> {
  return getSessionStore<ProductSearchSession>();
}

export async function loadSession(sessionId: string): Promise<ProductSearchSession | undefined> {
  if (!/^pcs_[a-z0-9]{8,40}$/i.test(sessionId)) return undefined;
  return conversationSessionStore().get(PREFIX + sessionId);
}

export async function saveSession(session: ProductSearchSession): Promise<void> {
  await conversationSessionStore().set(PREFIX + session.sessionId, session, TTL_MS);
}

export async function deleteSession(sessionId: string): Promise<void> {
  if (!/^pcs_[a-z0-9]{8,40}$/i.test(sessionId)) return;
  await conversationSessionStore().delete(PREFIX + sessionId);
}
