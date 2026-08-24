import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { parseIntent } from "@/lib/agent/intent-parser";
import { keepRelevantProducts } from "@/lib/agent/bind-intent";
import { selectCandidates } from "@/lib/agent/candidates";
import { compareCandidates } from "@/lib/agent/compare";
import { shopTalk } from "@/lib/agent/shop-talk";
import { inferTaste } from "@/lib/agent/taste";
import { searchMerchantCatalog } from "@/lib/ucp/catalog";
import { arrivesBy, etaDate, parseDeliverByDate } from "@/lib/agent/delivery";
import { isShopFollowUp } from "@/lib/chat/history-talk";

export type DiscoverMemory = {
  lookingFor?: string;
  lastPicks?: string[];
  lastOrder?: string;
  pastChats?: string[];
  typicalBudget?: number;
  brands?: string[];
  likesValue?: boolean;
  likesSpeed?: boolean;
  occasions?: string[];
  nouns?: string[];
  wantsEveryday?: boolean;
  depth?: "new" | "warming" | "growing" | "deep";
  historyTurns?: number;
  facts?: string[];
  snippets?: {
    personality?: string;
    title: string;
    lookingFor?: string;
    lastUser?: string;
    lastAssistant?: string;
  }[];
  conversations?: { personality?: string; title: string; lookingFor?: string }[];
};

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
  const constraints = await parseIntent(utterance, previous);
  if (
    input.catalogQuery?.trim() &&
    (isShopFollowUp(utterance) ||
      !constraints.searchQuery ||
      constraints.searchQuery.trim().length < 3 ||
      /recommend|something/i.test(constraints.searchQuery))
  ) {
    constraints.searchQuery = (previous?.searchQuery || input.catalogQuery).trim();
    if (previous?.productNoun && !constraints.productNoun) constraints.productNoun = previous.productNoun;
    if (previous?.category && !constraints.category) constraints.category = previous.category;
    if (previous?.audience && !constraints.audience) constraints.audience = previous.audience;
  }
  const { products, meta } = await searchMerchantCatalog(constraints);

  const pool = products.filter((product) => product.source === "quickcommerce");
  const bound = keepRelevantProducts(pool, constraints);
  const storeHits = constraints.preferredMerchant
    ? (bound.length > 0 ? bound : pool).filter((product) =>
        `${product.merchant ?? ""} ${product.ships_from ?? ""}`
          .toLowerCase()
          .includes(constraints.preferredMerchant!.toLowerCase())
      )
    : [];
  let live = storeHits.length > 0 ? storeHits : bound.length > 0 ? bound : pool;
  const deliverBy = constraints.deliverBy
    ? new Date(`${constraints.deliverBy}T00:00:00`)
    : parseDeliverByDate(utterance);
  if (deliverBy) {
    const onTime = live.filter((product) => arrivesBy(product, deliverBy));
    live =
      onTime.length > 0
        ? onTime
        : [...live].sort((a, b) => etaDate(a).getTime() - etaDate(b).getTime());
  }

  const cheaperAsk = /\b(cheaper|sasta|lower)\b/i.test(utterance);
  const ranked = live;
  let candidates = selectCandidates(
    ranked,
    constraints,
    ranked.length > 0 ? Math.min(6, ranked.length) : 4
  );
  const cheapestFloor =
    cheaperAsk &&
    candidates.length > 0 &&
    previous?.maxPrice != null &&
    candidates.every((row) => row.product.price >= (constraints.maxPrice ?? 0));

  if (cheapestFloor) {
    candidates = [...candidates]
      .sort((a, b) => a.product.price - b.product.price)
      .map((candidate) => ({ ...candidate, tradeoff: undefined }));
  }

  const taste = inferTaste({
    userUtterances: history.filter((turn) => turn.role === "user").map((turn) => turn.text),
    lookingFor: memory?.lookingFor,
    lastPicks: memory?.lastPicks?.map((pick) => {
      const match = pick.match(/^(.*) at ₹(\d+)/);
      return match ? { name: match[1], price: Number(match[2]) } : { name: pick, price: 0 };
    }),
    lastOrder: memory?.lastOrder,
    pastChats: memory?.pastChats,
    lastConstraints: constraints,
  });
  if (memory?.typicalBudget) taste.typicalBudget = memory.typicalBudget;
  if (memory?.brands?.length) taste.brands = Array.from(new Set([...memory.brands, ...taste.brands]));
  if (memory?.likesValue) taste.likesValue = true;
  if (memory?.likesSpeed) taste.likesSpeed = true;
  if (memory?.wantsEveryday) taste.wantsEveryday = true;
  if (memory?.occasions?.length) {
    taste.occasions = Array.from(new Set([...memory.occasions, ...taste.occasions]));
  }
  if (memory?.nouns?.length) {
    taste.nouns = Array.from(new Set([...memory.nouns, ...taste.nouns]));
  }
  if (memory?.pastChats?.length) {
    taste.pastChats = Array.from(new Set([...memory.pastChats, ...taste.pastChats])).slice(0, 12);
  }

  const compared = compareCandidates(candidates, constraints, taste);
  candidates = compared.candidates;

  const { reply, followUps, usedAI } = await shopTalk({
    utterance,
    constraints,
    candidates,
    cheapestFloor,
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
