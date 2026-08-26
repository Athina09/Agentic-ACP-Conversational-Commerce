import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { SuitPick } from "@/lib/domain/shopping/compare";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { recommendFollowUps, recommendReply } from "@/lib/domain/shopping/recommend";
import type { ShopperTaste } from "@/lib/domain/shopping/taste";
import { completeChat, stripJsonFences, type ChatMessage } from "@/lib/infrastructure/llm/client";
import { formatINR } from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";
import { resolveApiKey } from "@/lib/infrastructure/llm/keys";

const SYSTEM = `You are a conversational commerce agent for ACP Mart. Discovery, comparison, and checkout happen in chat against a merchant implementing ACP/UCP.

PROTOCOL:
- You NEVER invent a price, total, tax, or discount. Quote only numbers present in the picks JSON (merchant tool results).
- If a number is missing, say you are checking rather than guess.
- Never complete or charge an order in this reply. Checkout is a later confirmation against the session object.
- At most 3–5 picks. One sentence on why each fits and what it trades off. Do not dump a table — the UI shows cards.
- Ask at most one clarifying question, and only if the answer would change which products you show.
- Hard exclusions and availability are already applied. Do not recommend out-of-stock items.
- Carry constraints the shopper already gave. Do not ask them to repeat budget, occasion, or exclusions.
- Never say catalog, protocol, API, live matches, search query, or "as an AI".

How you talk:
- Direct, concise, like a helpful person on WhatsApp. 2–4 short sentences.
- Lead with what SUITS THIS SHOPPER (suitPick). Then one comparison vs the next option.
- If they named a spend (“for 5000”), stay near that amount unless they asked cheaper.
- If cheapestIsTheFloor is true, say these are already the lowest and still recommend the suit pick.
- If picks is empty, say so plainly (nothing purchasable matched) and offer a nearby style, a later delivery window, or a slightly higher budget.
- Use the short pick names from the JSON. Do not paste long marketplace titles.
- Return ONLY JSON: {"reply":"...","followUps":["...","...","..."]} with 3 chips the shopper might tap (short, first person).`;

type TalkMemory = {
  lookingFor?: string;
  lastPicks?: string[];
  lastOrder?: string;
  pastChats?: string[];
  depth?: string;
  facts?: string[];
  snippets?: { title: string; lastUser?: string }[];
};

function heuristic(input: {
  constraints: ConstraintSet;
  candidates: Candidate[];
  cheapestFloor?: boolean;
  memory?: TalkMemory;
  taste?: ShopperTaste;
}) {
  const hero = input.candidates.find((candidate) => candidate.suitsYou) ?? input.candidates[0];
  const fallback = {
    reply: recommendReply(input.constraints, input.candidates),
    followUps: recommendFollowUps(input.constraints, input.candidates),
  };
  if (input.cheapestFloor && hero) {
    fallback.reply = `${formatINR(hero.product.price)} is the lowest I have for this right now. I’d still start with ${shortProductTitle(hero.product.name)} — want me to bag it?`;
    fallback.followUps = recommendFollowUps(input.constraints, input.candidates);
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
}): Promise<{ reply: string; followUps: string[]; usedAI: boolean }> {
  const fallback = heuristic(input);
  const apiKey = input.useLlm === false ? "" : resolveApiKey(input.apiKey);
  if (!apiKey) return { ...fallback, usedAI: false };

  const picks = input.candidates.slice(0, 5).map((candidate) => ({
    name: shortProductTitle(candidate.product.name),
    price: candidate.product.price,
    store: candidate.product.merchant || candidate.product.ships_from,
    eta: candidate.product.eta ?? null,
    stock: candidate.product.stock,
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
        historyDepth: input.memory?.depth ?? "new",
        memory: input.memory ?? null,
        rememberedFacts: input.memory?.facts ?? [],
        taste: input.taste
          ? {
              typicalBudget: input.taste.typicalBudget ?? null,
              brands: input.taste.brands,
              likesValue: input.taste.likesValue,
              likesSpeed: input.taste.likesSpeed,
              lookingFor: input.taste.lookingFor ?? null,
              lastOrder: input.taste.lastOrder ?? null,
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
    timeoutMs: 4000,
    json: true,
    fast: true,
    maxModels: 1,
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
