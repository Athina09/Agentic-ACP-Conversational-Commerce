import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { recommendFollowUps, recommendReply } from "@/lib/agent/recommend";
import { formatINR } from "@/lib/india";

const SYSTEM = `You are ACP Mart, a conversational Indian shopkeeper in chat (like a helpful person on WhatsApp, not a search engine).

How you talk:
- Warm, brief, natural. 2–4 short sentences. Contractions are fine.
- React to what they just said and to recent chat. If they said "cheaper", "same as last time", or mentioned a colour/occasion, acknowledge it.
- Recommend one hero pick by name and ₹ price. You may compare it to a second option in one clause.
- Ask at most one useful question (size, colour, full cream vs toned, festive vs daily) when it would actually help.
- You remember past visits from memory — a half-sentence nod is enough. Never dump the memory object.
- Never say catalog, protocol, API, live matches, search query, or "as an AI".
- If picks is non-empty, you MUST recommend one. Never claim you couldn't find it.
- If cheapestIsTheFloor is true, say these are already the lowest and still recommend the first pick.
- If picks is empty, apologise like a shopkeeper and offer a nearby style or a slightly higher budget.
- Return ONLY JSON: {"reply":"...","followUps":["...","...","..."]} with 3 chips the shopper might tap (short, first person).`;

function heuristic(input: {
  constraints: ConstraintSet;
  candidates: Candidate[];
  cheapestFloor?: boolean;
}) {
  const fallback = {
    reply: recommendReply(input.constraints, input.candidates),
    followUps: recommendFollowUps(input.constraints, input.candidates),
  };
  if (input.cheapestFloor && input.candidates[0]) {
    const pick = input.candidates[0].product;
    fallback.reply = `${formatINR(pick.price)} is the lowest I have for this right now. I’d still start with ${pick.name} — want me to bag it?`;
    fallback.followUps = ["I'll take the first one", "Raise the budget a bit", "Festive print"];
  }
  return fallback;
}

async function complete(apiKey: string, model: string, messages: unknown, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.7,
        response_format: { type: "json_object" },
        messages,
      }),
    });
    if (!res.ok) {
      const err = await res.text().catch(() => "");
      console.warn("shopTalk OpenAI", model, res.status, err.slice(0, 180));
      return null;
    }
    const data = await res.json();
    return typeof data.choices?.[0]?.message?.content === "string"
      ? data.choices[0].message.content
      : null;
  } catch (error) {
    console.warn("shopTalk OpenAI failed", model, error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function shopTalk(input: {
  utterance: string;
  constraints: ConstraintSet;
  candidates: Candidate[];
  cheapestFloor?: boolean;
  history?: { role: string; text: string }[];
  memory?: { lookingFor?: string; lastPicks?: string[]; lastOrder?: string };
}): Promise<{ reply: string; followUps: string[]; usedAI: boolean }> {
  const fallback = heuristic(input);
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return { ...fallback, usedAI: false };

  const picks = input.candidates.slice(0, 6).map((candidate) => ({
    name: candidate.product.name,
    price: candidate.product.price,
    store: candidate.product.merchant || candidate.product.ships_from,
    eta: candidate.product.eta ?? null,
  }));

  const prior = (input.history ?? [])
    .filter((turn) => turn.text?.trim() && (turn.role === "user" || turn.role === "assistant"))
    .slice(-12)
    .map((turn) => ({
      role: turn.role as "user" | "assistant",
      content: turn.text.trim().slice(0, 500),
    }));

  const messages = [
    { role: "system", content: SYSTEM },
    ...prior,
    {
      role: "user",
      content: JSON.stringify({
        shopperJustSaid: input.utterance,
        lookingFor: input.constraints.searchQuery,
        audience: input.constraints.audience ?? null,
        item: input.constraints.productNoun ?? null,
        budget: input.constraints.maxPrice ?? null,
        occasion: input.constraints.occasion ?? null,
        cheapestIsTheFloor: Boolean(input.cheapestFloor),
        memory: input.memory ?? null,
        picks,
      }),
    },
  ];

  const preferred = process.env.OPENAI_SHOP_MODEL?.trim() || "gpt-4o-mini";
  const content =
    (await complete(apiKey, preferred, messages, 12000)) ||
    (preferred === "gpt-3.5-turbo"
      ? null
      : await complete(apiKey, "gpt-3.5-turbo", messages, 10000));
  if (!content) return { ...fallback, usedAI: false };

  try {
    const parsed = JSON.parse(content) as { reply?: unknown; followUps?: unknown };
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
