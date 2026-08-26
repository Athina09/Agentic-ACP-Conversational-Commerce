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
import { getUcpManifest, hasCapability } from "@/lib/application/protocol/manifest";
import { getDiscounts } from "@/lib/application/protocol/discounts";
import { MAX_SHOP_CANDIDATES } from "@/lib/domain/shopping/candidates";

export type { DiscoverMemory } from "@/lib/domain/shopping/memory";

const ORIGIN = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000";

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

  const manifest = getUcpManifest(ORIGIN);
  if (!hasCapability(manifest, "dev.ucp.shopping.catalog.search")) {
    return {
      constraints,
      reply:
        "This merchant has not published catalog search, so I cannot look up products here. Try another shop, or I can keep chatting.",
      followUps: ["Recommend anyway", "That's all"],
      usedAI: false,
      catalog: undefined,
      candidates: [],
    };
  }

  const catalogStarted = Date.now();
  let products;
  let meta;
  try {
    const searched = await searchMerchantCatalog(constraints);
    products = searched.products;
    meta = searched.meta;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "network error";
    return {
      constraints,
      reply: `Catalog search failed (${detail}). I can retry the same query or widen it.`,
      followUps: ["Retry search", "Something nearby", "That's all"],
      usedAI: false,
      catalog: undefined,
      candidates: [],
    };
  }
  const catalogMs = Date.now() - catalogStarted;
  const live = filterByDelivery(pickLivePool(products, constraints), utterance, constraints);
  const discounts = hasCapability(manifest, "dev.ucp.shopping.discounts")
    ? getDiscounts({
        category: constraints.category,
        productIds: live.map((product) => product.id),
      })
    : [];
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
  candidates = compared.candidates.slice(0, MAX_SHOP_CANDIDATES).map((candidate) => {
    const discount = discounts.find((row) => row.productId === candidate.product.id);
    return discount
      ? {
          ...candidate,
          merchantDiscount: { label: discount.label, amount: discount.amount / 100 },
        }
      : candidate;
  });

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
