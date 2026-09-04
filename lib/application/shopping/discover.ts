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
import { extractTurnSignals } from "@/lib/application/chat/extract-signals";
import { inferTaste } from "@/lib/domain/shopping/taste";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";
import { extractSearchIntentWithGemini } from "@/lib/application/shopping/discovery/gemini-intent";
import { mergeIntent } from "@/lib/domain/shopping/intent";
import { parseSimilarOrdinal } from "@/lib/domain/shopping/intent-extras";
import { extractProductNoun } from "@/lib/domain/shopping/search-query";
import { applyProfileToConstraints } from "@/lib/domain/shopping/profile";
import { clarifyingQuestion, needsPreferenceClarification } from "@/lib/domain/shopping/clarify";
import { isShopFollowUp, widensShopSearch } from "@/lib/domain/chat/history";
import { getUcpManifest, hasCapability } from "@/lib/application/protocol/manifest";
import { getDiscounts } from "@/lib/application/protocol/discounts";
import { shopCandidateLimit, type Candidate } from "@/lib/domain/shopping/candidates";
import { emitProtocolTrace } from "@/lib/infrastructure/protocol/trace";
import {
  candidateHitsExclusion,
  isPriceHesitant,
  type TurnSignals,
} from "@/lib/domain/chat/signals";

function applyExclusions(candidates: Candidate[], exclude?: string[]) {
  if (!exclude?.length) return candidates;
  const kept = candidates.filter(
    (candidate) =>
      !candidateHitsExclusion(
        `${candidate.product.merchant ?? ""} ${candidate.product.brand ?? ""} ${candidate.product.source} ${candidate.product.name} ${candidate.product.description ?? ""}`,
        exclude
      )
  );
  return kept.length > 0 ? kept : candidates;
}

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
  signals?: TurnSignals;
}) {
  const utterance = input.utterance.trim();
  const previous = input.previous;
  const history = input.history ?? [];
  const memory = input.memory;
  const heuristic = applyCatalogQueryOverride(
    await parseIntent(utterance, previous),
    utterance,
    input.catalogQuery,
    previous
  );
  const llmIntent = await extractSearchIntentWithGemini({
    apiKey: input.apiKey,
    utterance,
    history,
    previous,
  });
  let constraints = llmIntent ? mergeIntent(heuristic, llmIntent) : heuristic;
  // An answer to a clarifying question ("silk, red, under 3000") rarely re-states the
  // product noun, and its free-text shape won't reliably match isShopFollowUp's phrasing
  // patterns — so resuming from a clarify prompt always carries the prior item forward.
  const resumingFromClarify = Boolean(previous?.clarifyingAsked);
  const refining = Boolean(
    previous && (isShopFollowUp(utterance) || widensShopSearch(utterance) || resumingFromClarify)
  );
  if (llmIntent?.searchQuery?.trim() && !refining) {
    const query = llmIntent.searchQuery.trim();
    constraints = {
      ...constraints,
      searchQuery: query,
      productNoun: extractProductNoun(query) || constraints.productNoun,
    };
  }
  if (refining && previous) {
    constraints = {
      ...constraints,
      // A clarify answer's free text ("silk, red, under 3000") can accidentally look
      // like a fresh search query once stopwords are stripped — trust the item the
      // clarifying question was already about instead of that guess.
      searchQuery: resumingFromClarify
        ? previous.searchQuery
        : heuristic.searchQuery || previous.searchQuery,
      productNoun: heuristic.productNoun || previous.productNoun,
      category: heuristic.category || previous.category,
      brand: heuristic.brand,
    };
  }
  if (previous && !constraints.searchQuery.trim() && previous.searchQuery) {
    constraints = { ...previous, ...constraints, searchQuery: previous.searchQuery };
  }

  const similarIndex = parseSimilarOrdinal(utterance);
  if (similarIndex && memory?.recentPicks?.[similarIndex - 1]) {
    constraints.similarTo = memory.recentPicks[similarIndex - 1];
  }
  if (memory?.brands?.length) {
    constraints.brands = Array.from(new Set([...(constraints.brands ?? []), ...memory.brands]));
  }
  if (memory?.excludedBrands?.length) {
    constraints.excludedBrands = Array.from(
      new Set([...(constraints.excludedBrands ?? []), ...memory.excludedBrands])
    );
  }
  constraints = applyProfileToConstraints(constraints, {
    brands: memory?.brands ?? [],
    sizes: memory?.sizes ?? [],
    colors: memory?.colors ?? [],
    styles: memory?.styles ?? [],
    dislikes: memory?.excludedBrands ?? [],
    typicalBudget: memory?.typicalBudget,
    language: memory?.language,
  });

  // For high-variance items (saree, kurti, ...) with no material/colour/budget yet
  // and no profile history to fill the gap, ask once before searching rather than
  // guessing — a follow-up answer (or "Just show me options") resumes the search.
  if (!resumingFromClarify && needsPreferenceClarification(constraints, previous)) {
    const { reply, followUps } = clarifyingQuestion(constraints);
    return {
      constraints: { ...constraints, clarifyingAsked: true },
      reply,
      followUps,
      usedAI: false,
      catalog: undefined,
      candidates: [],
    };
  }

  const manifest = getUcpManifest(ORIGIN);
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "GET",
    path: "/.well-known/ucp",
    status: 200,
    direction: "response",
    phase: "DISCOVER",
    label: "GET /.well-known/ucp",
    payload: manifest,
  });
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

  let products;
  let meta;
  const signalsPromise = input.signals
    ? Promise.resolve(input.signals)
    : extractTurnSignals({
        utterance,
        history,
        previous: memory?.signals,
        recentPicks: memory?.recentPicks,
        constraints,
        apiKey: input.apiKey,
      });
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "POST",
    path: "/api/ucp/catalog/search",
    direction: "request",
    phase: "DISCOVER",
    label: "POST catalog.search",
    payload: {
      capability: "dev.ucp.shopping.catalog.search",
      query: constraints.searchQuery,
      context: { currency: "INR", country: "IN" },
      filters: {
        category: constraints.category,
        maxPrice: constraints.maxPrice,
        productNoun: constraints.productNoun,
      },
    },
  });
  let signals: TurnSignals | undefined;
  try {
    const [searched, extracted] = await Promise.all([searchMerchantCatalog(constraints), signalsPromise]);
    products = searched.products;
    meta = searched.meta;
    signals = extracted;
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
  const live = filterByDelivery(pickLivePool(products, constraints), utterance, constraints);
  const discounts = hasCapability(manifest, "dev.ucp.shopping.discounts")
    ? getDiscounts({
        category: constraints.category,
        productIds: live.map((product) => product.id),
      })
    : [];
  const ranked = rankForUtterance(live, constraints, utterance, previous);
  let candidates = applyExclusions(ranked.candidates, [
    ...(signals?.hard_constraints.exclude ?? []),
    ...(constraints.excludedBrands ?? []),
  ]);
  const cheapestFloor = ranked.cheapestFloor;
  const offerCheaper = Boolean(signals && isPriceHesitant(signals, utterance, history));
  if (offerCheaper && candidates.length > 1) {
    candidates = [...candidates].sort((a, b) => a.product.price - b.product.price);
  }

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
      purchases: memory?.purchases,
      preferences: {
        brands: memory?.brands,
        colors: memory?.colors,
        sizes: memory?.sizes,
        styles: memory?.styles,
        dislikes: memory?.excludedBrands,
        typicalBudget: memory?.typicalBudget,
        language: memory?.language,
      },
    }),
    memory
  );

  const compared = compareCandidates(candidates, constraints, taste);
  const displayLimit = shopCandidateLimit(constraints);
  candidates = compared.candidates.slice(0, displayLimit).map((candidate) => {
    const discount = discounts.find((row) => row.productId === candidate.product.id);
    return discount
      ? {
          ...candidate,
          merchantDiscount: { label: discount.label, amount: discount.amount / 100 },
        }
      : candidate;
  });

  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "POST",
    path: "/api/ucp/catalog/search",
    status: 200,
    direction: "response",
    phase: "DISCOVER",
    label: "POST catalog.search · 200",
    payload: {
      ucp: { version: manifest.ucp?.version, capability: "dev.ucp.shopping.catalog.search" },
      catalog: meta,
      hits: candidates.length,
      products: candidates.map((candidate) => ({
        id: candidate.product.id,
        title: candidate.product.name,
        merchant: candidate.product.merchant,
        source: candidate.product.source,
        price: candidate.product.price,
      })),
    },
  });

  const { reply, followUps, usedAI } = await shopTalk({
    utterance,
    constraints,
    candidates,
    cheapestFloor: Boolean(cheapestFloor),
    history,
    memory: memory ? { ...memory, signals } : { signals },
    taste,
    suitPick: compared.suitPick,
    apiKey: input.apiKey,
    useLlm: Boolean(input.apiKey),
    system: input.shopSystem,
    signals,
    offerCheaper,
  });

  return {
    constraints,
    reply,
    followUps,
    usedAI,
    suitPick: compared.suitPick,
    catalog: meta,
    candidates,
    signals,
  };
}
