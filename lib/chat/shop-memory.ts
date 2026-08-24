import type { ChatMessage } from "@/components/chat/types";
import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";

const KEY = "acp-shop-memory-v2";

export type ShopMemory = {
  messages: ChatMessage[];
  previous?: ConstraintSet;
  lastPicks: { id: string; name: string; price: number }[];
  lastOrder?: string;
  lookingFor?: string;
  updatedAt: number;
};

export function emptyMemory(): ShopMemory {
  return { messages: [], lastPicks: [], updatedAt: Date.now() };
}

export function loadShopMemory(): ShopMemory | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ShopMemory;
    if (!parsed || !Array.isArray(parsed.messages)) return null;
    const week = 7 * 24 * 60 * 60 * 1000;
    if (parsed.updatedAt && Date.now() - parsed.updatedAt > week) return parsed;
    return parsed;
  } catch {
    return null;
  }
}

export function saveShopMemory(memory: ShopMemory) {
  if (typeof window === "undefined") return;
  const messages = memory.messages.filter((message) => message.role !== "loading");
  window.localStorage.setItem(
    KEY,
    JSON.stringify({ ...memory, messages, updatedAt: Date.now() })
  );
}

export function clearShopMemory() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}

export function memoryNotes(memory: ShopMemory | null) {
  if (!memory) return undefined;
  return {
    lookingFor: memory.lookingFor,
    lastPicks: memory.lastPicks.map((pick) => `${pick.name} at ₹${pick.price}`).slice(0, 4),
    lastOrder: memory.lastOrder,
  };
}

export function picksFromCandidates(candidates: Candidate[]) {
  return candidates.slice(0, 4).map((candidate) => ({
    id: candidate.product.id,
    name: candidate.product.name,
    price: candidate.product.price,
  }));
}
