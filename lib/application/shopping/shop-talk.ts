import { INTENT_EMOTION_BLOCK } from "@/lib/application/chat/intent-emotion-prompt";
import {
  behaviorNoteFromSignals,
  isPriceHesitant,
  wantsImmediateOptions,
  type TurnSignals,
} from "@/lib/domain/chat/signals";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { SuitPick } from "@/lib/domain/shopping/compare";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { recommendFollowUps, recommendReply } from "@/lib/domain/shopping/recommend";
import type { ShopperTaste } from "@/lib/domain/shopping/taste";
import { completeChat, stripJsonFences, type ChatMessage } from "@/lib/infrastructure/llm/client";
import { formatINR } from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";
import { resolveApiKey } from "@/lib/infrastructure/llm/keys";

const SYSTEM = `You are a conversational commerce agent for ACP Mart — a personal shopping assistant.

- PROTOCOL:
- You NEVER invent a price, total, tax, rating, review count, discount, or availability. Quote only numbers present in the picks JSON.
- For each mentioned pick, you may add one short "why" grounded in those facts (budget, color, rating, use case) plus the shopper profile (brands, sizes, colours, styles, dislikes, last buys).
- Never complete or charge an order in this reply.
- The UI already shows product cards + a numbered ranking. Your reply is a SHORT intro (1–2 sentences max). Do not narrate every pick.
- Ask at most one clarifying question, only if it would change which products you show. If tone is frustrated or rushed, ask none.
- Never say catalog, protocol, API, live matches, search query, or "as an AI".
- If taste.language is Hindi, Tamil, Hinglish, or Tanglish, reply in that mix. Keep product names in English.

${INTENT_EMOTION_BLOCK}

How you talk:
- Fast and scannable. One short beat (occasion tip or criteria), then "here are a few solid picks".
- Do NOT write a long suit-you essay — ranking is under the cards.
- If offerCheaper is true, mention the cheaper lane in one clause.
- If picks is empty, say so plainly and offer a nearby style / budget / store.
- Return ONLY JSON: {"reply":"...","followUps":["...","...","..."]}
- followUps must be refine chips the shopper can tap, e.g. "black ones", "under 2000", "loafers vs oxfords" — NOT "I'll take that" or "Yes, pay".`;

type TalkMemory = {
  lookingFor?: string;
  lastPicks?: string[];
  lastOrder?: string;
  pastChats?: string[];
  depth?: string;
  facts?: string[];
  snippets?: { title: string; lastUser?: string }[];
  signals?: TurnSignals;
};

function cheaperCandidate(candidates: Candidate[]) {
  return [...candidates].sort((a, b) => a.product.price - b.product.price)[0];
}

function heuristic(input: {
  utterance?: string;
  constraints: ConstraintSet;
  candidates: Candidate[];
  cheapestFloor?: boolean;
  memory?: TalkMemory;
  taste?: ShopperTaste;
  signals?: TurnSignals;
  offerCheaper?: boolean;
}) {
  const hero = input.candidates.find((candidate) => candidate.suitsYou) ?? input.candidates[0];
  const fallback = {
    reply: recommendReply(input.constraints, input.candidates),
    followUps: recommendFollowUps(input.constraints, input.candidates),
  };
  if (input.cheapestFloor && hero) {
    fallback.reply = `These are already the lowest I have — I'd still start with ${shortProductTitle(hero.product.name)}.`;
  }
  if (!hero) return fallback;

  const tone = input.signals?.emotional_tone;

  if (input.offerCheaper || (input.signals && isPriceHesitant(input.signals, input.utterance ?? ""))) {
    const cheaper = cheaperCandidate(input.candidates) ?? hero;
    const discount = cheaper.merchantDiscount;
    fallback.reply = discount
      ? `Cheaper lane: ${shortProductTitle(cheaper.product.name)} at ${formatINR(cheaper.product.price)} — ${discount.label}.`
      : `Cheaper lane: ${shortProductTitle(cheaper.product.name)} at ${formatINR(cheaper.product.price)}.`;
    return fallback;
  }
  if (tone === "frustrated" || tone === "rushed") {
    fallback.reply = `Here are the quickest solid picks:`;
    return fallback;
  }
  if (tone === "anxious") {
    fallback.reply = `Safe, interview-friendly options — tap one to compare stores:`;
    return fallback;
  }
  if (tone === "excited") {
    fallback.reply = `Nice — a few strong options. Open one to navigate stores:`;
    return fallback;
  }
  return fallback;
}

export async function shopTalk(input: {
  utterance: string;
  constraints: ConstraintSet;
  candidates: Candidate[];
  cheapestFloor?: boolean;
  history?: { role: string; text: string }[];
  memory?: TalkMemory;
  taste?: ShopperTaste;
  suitPick?: SuitPick;
  apiKey?: string;
  useLlm?: boolean;
  system?: string;
  signals?: TurnSignals;
  offerCheaper?: boolean;
}): Promise<{ reply: string; followUps: string[]; usedAI: boolean }> {
  const fallback = heuristic(input);
  const apiKey = input.useLlm === false ? "" : resolveApiKey(input.apiKey);
  if (!apiKey) return { ...fallback, usedAI: false };
  if (input.candidates.length === 0) return { ...fallback, usedAI: false };

  const picks = input.candidates.slice(0, 12).map((candidate) => ({
    name: shortProductTitle(candidate.product.name),
    price: candidate.product.price,
    mrp: candidate.product.mrp,
    rating: candidate.product.rating,
    reviewCount: candidate.product.review_count,
    store: candidate.product.merchant || candidate.product.ships_from,
    source: candidate.product.source ?? null,
    brand: candidate.product.brand ?? null,
    eta: candidate.product.eta ?? null,
    stock: candidate.product.stock,
    url: candidate.product.deeplink || candidate.product.productUrl || null,
    tradeoff: candidate.tradeoff ?? null,
    why: candidate.reasoning,
    merchantDiscount: candidate.merchantDiscount ?? null,
    suitsYou: Boolean(candidate.suitsYou),
    suitWhy: candidate.suitWhy ?? null,
  }));

  const historyKeep =
    input.memory?.depth === "deep" ? 36 : input.memory?.depth === "growing" ? 28 : 20;
  const prior = (input.history ?? [])
    .filter((turn) => turn.text?.trim() && (turn.role === "user" || turn.role === "assistant"))
    .slice(-historyKeep)
    .map((turn) => ({
      role: turn.role as "user" | "assistant",
      content: turn.text.trim().slice(0, input.memory?.depth === "deep" ? 700 : 500),
    }));

  const messages: ChatMessage[] = [
    { role: "system", content: `${SYSTEM.split("How you talk:")[0].trim()}\n\n${input.system?.trim() || SYSTEM}` },
    ...prior,
    {
      role: "user",
      content: JSON.stringify({
        shopperJustSaid: input.utterance,
        lookingFor: input.constraints.searchQuery,
        audience: input.constraints.audience ?? null,
        item: input.constraints.productNoun ?? null,
        budget: input.constraints.maxPrice ?? null,
        spendNearBudget: input.constraints.priceIntent === "around",
        occasion: input.constraints.occasion ?? null,
        cheapestIsTheFloor: Boolean(input.cheapestFloor),
        offerCheaper: Boolean(input.offerCheaper),
        signals: input.signals ?? input.memory?.signals ?? null,
        behaviorNote: input.signals ? behaviorNoteFromSignals(input.signals, input.utterance) : null,
        userWordCount: input.utterance.trim().split(/\s+/).filter(Boolean).length,
        historyDepth: input.memory?.depth ?? "new",
        memory: input.memory ?? null,
        rememberedFacts: input.memory?.facts ?? [],
        taste: input.taste
          ? {

              brands: input.taste.brands,
              likesValue: input.taste.likesValue,
              likesSpeed: input.taste.likesSpeed,
              lookingFor: input.taste.lookingFor ?? null,
              lastOrder: input.taste.lastOrder ?? null,
              colors: input.taste.colors,
              sizes: input.taste.sizes,
              styles: input.taste.styles,
              dislikes: input.taste.dislikes,
              language: input.taste.language ?? null,
              pastChats: input.taste.pastChats.slice(0, 8),
            }
          : null,
        suitPick: input.suitPick ?? null,
        picks,
      }),
    },
  ];

  const content = await completeChat({
    apiKey,
    timeoutMs: input.signals && wantsImmediateOptions(input.signals) ? 2500 : 4000,
    json: true,
    fast: true,
    maxModels: 1,
    temperature: input.signals && wantsImmediateOptions(input.signals) ? 0.4 : 0.7,
    messages,
  });
  if (!content) return { ...fallback, usedAI: false };

  try {
    const parsed = JSON.parse(stripJsonFences(content)) as { reply?: unknown; followUps?: unknown };
    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : fallback.reply;
    const followUps = Array.isArray(parsed.followUps)
      ? parsed.followUps.filter((item): item is string => typeof item === "string").slice(0, 3)
      : fallback.followUps;
    return {
      reply,
      followUps: followUps.length > 0 ? followUps : fallback.followUps,
      usedAI: true,
    };
  } catch {
    return { ...fallback, usedAI: false };
  }
}
