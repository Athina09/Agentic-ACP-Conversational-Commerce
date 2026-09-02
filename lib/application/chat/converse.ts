import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import {
  historyWindowFor,
  looksLikeAffection,
  looksLikeGreeting,
  looksLikeParty,
  looksLikeShopping,
  isShopFollowUp,
  resolveShopQuery,
  wantsLiveCatalog,
} from "@/lib/domain/chat/history";
import { INTENT_EMOTION_BLOCK } from "@/lib/application/chat/intent-emotion-prompt";
import { behaviorNoteFromSignals, type TurnSignals } from "@/lib/domain/chat/signals";
import { completeChat } from "@/lib/infrastructure/llm/client";

export type LlmTalk = {
  reply: string;
  followUps: string[];
  shop: boolean;
  shopQuery?: string;
};

function parseTalk(content: string): LlmTalk | null {
  const shopMatch = content.match(/\[\[\s*shop:\s*([^\]]+?)\s*\]\]/i);
  const chipMatch = content.match(/\[\[\s*chips:\s*([^\]]+?)\s*\]\]/i);
  const reply = content
    .replace(/\[\[\s*shop:\s*[^\]]+?\]\]/gi, "")
    .replace(/\[\[\s*chips:\s*[^\]]+?\]\]/gi, "")
    .trim();
  if (!reply) return null;
  const followUps = chipMatch
    ? chipMatch[1]
        .split("|")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];
  return {
    reply,
    followUps,
    shop: Boolean(shopMatch),
    shopQuery: shopMatch?.[1]?.trim(),
  };
}

function talkHistory(history: { role: string; text: string }[], keep: number) {
  return history
    .filter((turn) => turn.text?.trim() && (turn.role === "user" || turn.role === "assistant"))
    .filter((turn) => !/What actually suits you is|Suits you:|₹\d{2,}/.test(turn.text))
    .slice(-keep)
    .map((turn) => ({
      role: (turn.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
      content: turn.text.trim().slice(0, 400),
    }));
}

export async function converseWithLlm(input: {
  apiKey: string;
  system: string;
  utterance: string;
  history: { role: string; text: string }[];
  memory?: DiscoverMemory;
  signals?: TurnSignals;
}): Promise<LlmTalk | null> {
  const greeting = looksLikeGreeting(input.utterance);
  const affection = looksLikeAffection(input.utterance);
  const shopNow = wantsLiveCatalog(input.utterance);
  const partyTalk = looksLikeParty(input.utterance) && !shopNow;
  const chatting = !shopNow && (greeting || affection || partyTalk || !looksLikeShopping(input.utterance));
  const keep = chatting ? 8 : Math.min(12, historyWindowFor(input.memory?.depth ?? "new"));
  const prior = talkHistory(input.history, keep);
  const memoryNote = affection
    ? "They said they love you or sent kisses. Be extremely warm. Do not mention shopping, kurtis, parties, or products."
    : partyTalk
    ? "They mentioned a party. Get excited like a friend. If they named a look (bodycon, dress, shoes), talk about THAT look. Do not dump kurtis, milk, or past orders. Do not fetch products unless they said recommend."
    : isShopFollowUp(input.utterance)
    ? "They are refining the live listings already on screen (faster store, cheaper, same item). Stay on that product. Do not switch into hang-out chat."
    : chatting
    ? "They are hanging out, not shopping. Answer THIS message like a close friend. If it's Tamil / a movie / oii / deii / how was your day, actually talk about that. Do not mention kurtis, parties, milk, last orders, or products unless they asked."
    : shopNow
    ? `They asked to find a product or named a store. After a short friendly line, shop the item they named this turn via the searchProducts tool across multiple sources. ${
        input.memory?.lookingFor ? `Last shop thread was ${input.memory.lookingFor}.` : ""
      }`
    : "No extra memory.";
  const toneNote = input.signals ? behaviorNoteFromSignals(input.signals, input.utterance) : "";
  const content = await completeChat({
    apiKey: input.apiKey,
    timeoutMs: chatting ? 8000 : 6000,
    temperature: chatting ? 0.95 : 0.7,
    maxModels: 1,
    messages: [
      {
        role: "system",
        content: `${input.system}\n\n${INTENT_EMOTION_BLOCK}\n\n${memoryNote}${toneNote ? `\n\n${toneNote}` : ""}`,
      },
      ...prior,
      { role: "user", content: input.utterance },
    ],
  });
  const parsed = content ? parseTalk(content) : null;
  if (!parsed) return null;
  if (shopNow || parsed.shop) {
    return {
      ...parsed,
      shop: true,
      shopQuery: resolveShopQuery(input.utterance, parsed.shopQuery) ?? parsed.shopQuery,
    };
  }
  return { ...parsed, shop: false, shopQuery: undefined };
}
