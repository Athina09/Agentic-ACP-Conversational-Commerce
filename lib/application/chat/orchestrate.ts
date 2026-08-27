import { discoverProducts } from "@/lib/application/shopping/discover";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { catalogAsk, asHistory } from "@/lib/application/chat/catalog-ask";
import { extractTurnSignals } from "@/lib/application/chat/extract-signals";
import {
  fallbackChatReply,
  isShopFollowUp,
  wantsLiveCatalog,
} from "@/lib/domain/chat/history";
import { converseWithLlm } from "@/lib/application/chat/converse";
import { personalityById } from "@/lib/domain/chat/personalities";
import { extractSignalsHeuristic, isPriceHesitant, wantsImmediateOptions } from "@/lib/domain/chat/signals";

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
  const heuristicSignals = extractSignalsHeuristic(utterance, {
    previous: memory?.signals,
    history,
    recentPicks: memory?.recentPicks,
    constraints: previous,
  });
  const shouldShop =
    persona.canShop &&
    (wantsLiveCatalog(utterance) ||
      persona.alwaysShop ||
      Boolean(previous?.searchQuery && isShopFollowUp(utterance)) ||
      Boolean(
        (wantsImmediateOptions(heuristicSignals) ||
          isPriceHesitant(heuristicSignals, utterance, history)) &&
          (previous?.searchQuery || memory?.lookingFor)
      ));
  const catalogQuery = catalogAsk(utterance, memory, history, undefined, previous);
  const extractInput = {
    utterance,
    history,
    previous: memory?.signals,
    recentPicks: memory?.recentPicks,
    constraints: previous,
    apiKey,
  };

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
    return {
      ...shopped,
      personalityId: persona.id,
      usedAI: Boolean(shopped.usedAI),
    };
  }

  const [llm, signals] = await Promise.all([
    !persona.alwaysShop && apiKey
      ? converseWithLlm({
          apiKey,
          system: persona.system,
          utterance,
          history,
          memory,
          signals: heuristicSignals,
        })
      : Promise.resolve(null),
    apiKey ? extractTurnSignals(extractInput) : Promise.resolve(heuristicSignals),
  ]);

  if (llm?.shop) {
    const shopped = await discoverProducts({
      utterance,
      catalogQuery: catalogAsk(utterance, memory, history, llm.shopQuery, previous),
      previous,
      history,
      memory,
      apiKey,
      shopSystem: persona.system,
      signals,
    });
    return {
      ...shopped,
      personalityId: persona.id,
      usedAI: Boolean(shopped.usedAI),
    };
  }

  const talked =
    llm ?? fallbackChatReply(persona.name, utterance, memory, !apiKey, history);

  return {
    reply: talked.reply,
    followUps: talked.followUps.length > 0 ? talked.followUps : persona.starters.slice(0, 3),
    candidates: [],
    personalityId: persona.id,
    usedAI: Boolean(llm),
    needsKey: !apiKey,
    signals,
  };
}
