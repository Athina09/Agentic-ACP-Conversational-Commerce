import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { parseIntent } from "@/lib/agent/intent-parser";
import { compareCandidates } from "@/lib/agent/compare";
import {
  applyCatalogQueryOverride,
  filterByDelivery,
  mergeTasteFromMemory,
  pickLivePool,
  rankForUtterance,
} from "@/lib/agent/discover-pool";
import { shopTalk } from "@/lib/agent/shop-talk";
import { inferTaste } from "@/lib/agent/taste";
import type { DiscoverMemory } from "@/lib/agent/types";
import { searchMerchantCatalog } from "@/lib/ucp/catalog";

export type { DiscoverMemory } from "@/lib/agent/types";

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
  const { products, meta } = await searchMerchantCatalog(constraints);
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
    apiKey: undefined,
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
