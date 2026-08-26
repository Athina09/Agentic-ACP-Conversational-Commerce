import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import {
  isShopFollowUp,
  lastProductAsk,
  looksLikeHistoryAsk,
  looksLikeStore,
  resolveShopQuery,
  stripRecommend,
  widensShopSearch,
} from "@/lib/domain/chat/history";

export type ChatHistoryTurn = { role: string; text: string };

export function asHistory(value: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (turn: unknown): turn is ChatHistoryTurn =>
      Boolean(
        turn &&
          typeof turn === "object" &&
          "role" in turn &&
          "text" in turn &&
          typeof (turn as { text: unknown }).text === "string"
      )
  );
}

export function shopUtterance(utterance: string, memory?: DiscoverMemory, shopQuery?: string) {
  const resolved = resolveShopQuery(utterance, shopQuery);
  if (resolved) return resolved;
  if (!looksLikeHistoryAsk(utterance)) return utterance;
  return memory?.lookingFor || memory?.facts?.[0] || utterance;
}

export function catalogAsk(
  utterance: string,
  memory: DiscoverMemory | undefined,
  history: ChatHistoryTurn[],
  shopQuery?: string,
  previous?: ConstraintSet
) {
  const cleaned = stripRecommend(utterance);
  if (looksLikeStore(utterance)) {
    const last = previous?.searchQuery?.trim() || memory?.lookingFor?.trim() || lastProductAsk(history);
    if (last) return shopUtterance(stripRecommend(last) || last, memory, shopQuery);
  }
  const followOn = isShopFollowUp(utterance) || /^(this|that|it|something|please)$/i.test(cleaned) || cleaned.length < 3;
  if (followOn) {
    if (widensShopSearch(utterance) && previous?.productNoun) {
      return previous.productNoun;
    }
    if (previous?.searchQuery?.trim()) return previous.searchQuery.trim();
    if (memory?.lookingFor?.trim()) return memory.lookingFor.trim();
    const last = lastProductAsk(history);
    if (last) return shopUtterance(stripRecommend(last) || last, memory, shopQuery);
    if (shopQuery?.trim()) return shopUtterance(shopQuery, memory, shopQuery);
  }
  if (cleaned.length >= 3 && !/^(this|that|it|something|please)$/i.test(cleaned)) {
    return shopUtterance(cleaned, memory, shopQuery);
  }
  const lastUser = lastProductAsk(history);
  if (shopQuery?.trim()) return shopUtterance(cleaned || shopQuery, memory, shopQuery);
  return shopUtterance(
    lastUser || previous?.searchQuery || memory?.lookingFor || cleaned || utterance,
    memory,
    shopQuery
  );
}
