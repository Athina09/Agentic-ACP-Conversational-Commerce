import { discoverProducts } from "@/lib/agent/discover";
import type { DiscoverMemory } from "@/lib/agent/types";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { catalogAsk, asHistory } from "@/lib/chat/catalog-ask";
import {
  fallbackChatReply,
  isShopFollowUp,
  looksLikeShoes,
  wantsLiveCatalog,
} from "@/lib/chat/history-talk";
import { converseWithLlm } from "@/lib/chat/llm-talk";
import { personalityById } from "@/lib/chat/personalities";

export type ChatOrchestrateInput = {
  utterance: string;
  personalityId?: string;
  previous?: ConstraintSet;
  history?: unknown;
  memory?: DiscoverMemory;
  apiKey?: string;
};

export async function orchestrateChat(input: ChatOrchestrateInput) {
  const utterance = input.utterance.trim();
  const persona = personalityById(input.personalityId || "ava");
  const previous = input.previous;
  const history = asHistory(input.history);
  const memory = input.memory;
  const apiKey = input.apiKey;
  const shouldShop =
    persona.canShop &&
    (wantsLiveCatalog(utterance) ||
      persona.alwaysShop ||
      Boolean(previous?.searchQuery && isShopFollowUp(utterance)));
  const catalogQuery = catalogAsk(utterance, memory, history, undefined, previous);

  const llm =
    !persona.alwaysShop && apiKey && !shouldShop
      ? await converseWithLlm({
          apiKey,
          system: persona.system,
          utterance,
          history,
          memory,
        })
      : null;
  const talked = persona.alwaysShop
    ? null
    : llm ?? (shouldShop ? null : fallbackChatReply(persona.name, utterance, memory, !apiKey, history));

  if (shouldShop) {
    const shopped = await discoverProducts({
      utterance,
      catalogQuery,
      previous,
      history,
      memory,
      apiKey,
      shopSystem: persona.system,
    });
    const clash = looksLikeShoes(utterance) && /\b(kurti|kurta|saree)\b/i.test(talked?.reply ?? "");
    const blendTalk =
      Boolean(talked?.reply && !clash && (talked.shop || wantsLiveCatalog(utterance))) &&
      !isShopFollowUp(utterance);
    return {
      ...shopped,
      reply: blendTalk ? `${talked?.reply}\n\n${shopped.reply}` : shopped.reply,
      followUps:
        shopped.candidates.length > 0
          ? shopped.followUps
          : talked?.followUps?.length
            ? talked.followUps
            : shopped.followUps,
      personalityId: persona.id,
      usedAI: Boolean(shopped.usedAI || llm),
    };
  }

  if (talked) {
    return {
      reply: talked.reply,
      followUps: talked.followUps.length > 0 ? talked.followUps : persona.starters.slice(0, 3),
      candidates: [],
      personalityId: persona.id,
      usedAI: Boolean(llm),
      needsKey: !apiKey,
    };
  }

  const fallback = fallbackChatReply(persona.name, utterance, memory, !apiKey, history);
  return {
    reply: fallback.reply,
    followUps: fallback.followUps,
    candidates: [],
    personalityId: persona.id,
    usedAI: false,
    needsKey: !apiKey,
  };
}
