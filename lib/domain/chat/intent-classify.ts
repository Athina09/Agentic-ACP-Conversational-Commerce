import {
  wantsCompare,
  wantsFirstItem,
  wantsPayNow,
  wantsSameAsLastTime,
  wantsSuitPick,
  wantsToStop,
  wantsConfirmPurchase,
  looksLikeEnthusiasm,
} from "@/lib/domain/chat/intents";
import {
  isShopFollowUp,
  looksLikeAffection,
  looksLikeGreeting,
  looksLikeHistoryAsk,
  looksLikeProductAsk,
} from "@/lib/domain/chat/history";

export type UserIntent =
  | { type: "shop"; query: string }
  | { type: "shop_follow_up"; modifier: string }
  | { type: "greeting" }
  | { type: "affection" }
  | { type: "compare" }
  | { type: "suit_pick" }
  | { type: "first_item" }
  | { type: "pay_now" }
  | { type: "confirm_purchase" }
  | { type: "same_as_last_time" }
  | { type: "stop" }
  | { type: "history_ask" }
  | { type: "chat" };

export function classifyIntent(utterance: string): UserIntent {
  const text = utterance.trim();
  if (wantsToStop(text)) return { type: "stop" };
  if (wantsSameAsLastTime(text)) return { type: "same_as_last_time" };
  if (looksLikeEnthusiasm(text)) return { type: "chat" };
  if (wantsConfirmPurchase(text)) return { type: "confirm_purchase" };
  if (wantsPayNow(text)) return { type: "pay_now" };
  if (wantsCompare(text)) return { type: "compare" };
  if (wantsFirstItem(text)) return { type: "first_item" };
  if (wantsSuitPick(text)) return { type: "suit_pick" };
  if (looksLikeAffection(text)) return { type: "affection" };
  if (looksLikeGreeting(text)) return { type: "greeting" };
  if (looksLikeHistoryAsk(text)) return { type: "history_ask" };
  if (isShopFollowUp(text)) return { type: "shop_follow_up", modifier: text };
  if (looksLikeProductAsk(text)) return { type: "shop", query: text };
  return { type: "chat" };
}
