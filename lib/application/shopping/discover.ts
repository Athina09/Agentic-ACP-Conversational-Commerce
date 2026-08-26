import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { parseIntent } from "@/lib/domain/shopping/intent";
import { compareCandidates } from "@/lib/domain/shopping/compare";
import {
  applyCatalogQueryOverride,
  filterByDelivery,
  mergeTasteFromMemory,
  pickLivePool,
  rankForUtterance,
} from "@/lib/application/shopping/discover-pool";
import { shopTalk } from "@/lib/application/shopping/shop-talk";
import { inferTaste } from "@/lib/domain/shopping/taste";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";

export type { DiscoverMemory } from "@/lib/domain/shopping/memory";

export async function discoverProducts(input: {
  utterance: string;
  catalogQuery?: string;
  previous?: ConstraintSet;
  history?: { role: string; text: string }[];
  memory?: DiscoverMemory;
  apiKey?: string;
  shopSystem?: string;
}) {
  const utterance = input.utterance.trim();
  const previous = input.previous;
  const history = input.history ?? [];
  const memory = input.memory;
  const constraints = applyCatalogQueryOverride(
    await parseIntent(utterance, previous),
    utterance,
    input.catalogQuery,
    previous
  );
  const catalogStarted = Date.now();
  const { products, meta } = await searchMerchantCatalog(constraints);
  const catalogMs = Date.now() - catalogStarted;
  const live = filterByDelivery(pickLivePool(products, constraints), utterance, constraints);
  const ranked = rankForUtterance(live, constraints, utterance, previous);
  let candidates = ranked.candidates;
  const cheapestFloor = ranked.cheapestFloor;

  const taste = mergeTasteFromMemory(
    inferTaste({
      userUtterances: history.filter((turn) => turn.role === "user").map((turn) => turn.text),
      lookingFor: memory?.lookingFor,
      lastPicks: memory?.lastPicks?.map((pick) => {
        const match = pick.match(/^(.*) at ₹(\d+)/);
        return match ? { name: match[1], price: Number(match[2]) } : { name: pick, price: 0 };
      }),
      lastOrder: memory?.lastOrder,
      pastChats: memory?.pastChats,
      lastConstraints: constraints,
    }),
    memory
  );

  const compared = compareCandidates(candidates, constraints, taste);
  candidates = compared.candidates;

  const { reply, followUps, usedAI } = await shopTalk({
    utterance,
    constraints,
    candidates,
    cheapestFloor: Boolean(cheapestFloor),
    history,
    memory,
    taste,
    suitPick: compared.suitPick,
    apiKey: input.apiKey,
    useLlm: catalogMs < 1200,
    system: input.shopSystem,
  });

  return {
    constraints,
    reply,
    followUps,
    usedAI,
    suitPick: compared.suitPick,
    catalog: meta,
    candidates,
  };
}
