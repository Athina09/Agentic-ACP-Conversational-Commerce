import { NextResponse } from "next/server";
import { discoverProducts, type DiscoverMemory } from "@/lib/agent/discover";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { fallbackChatReply, isShopFollowUp, lastProductAsk, looksLikeHistoryAsk, looksLikeShoes, looksLikeStore, resolveShopQuery, stripRecommend, wantsLiveCatalog } from "@/lib/chat/history-talk";
import { converseWithLlm } from "@/lib/chat/llm-talk";
import { apiKeyFromRequest, hasServerLlmKey } from "@/lib/chat/openai-key";
import { personalityById } from "@/lib/chat/personalities";

function asHistory(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (turn: unknown): turn is { role: string; text: string } =>
      Boolean(
        turn &&
          typeof turn === "object" &&
          "role" in turn &&
          "text" in turn &&
          typeof (turn as { text: unknown }).text === "string"
      )
  );
}

function shopUtterance(utterance: string, memory?: DiscoverMemory, shopQuery?: string) {
  const resolved = resolveShopQuery(utterance, shopQuery);
  if (resolved) return resolved;
  if (!looksLikeHistoryAsk(utterance)) return utterance;
  return memory?.lookingFor || memory?.facts?.[0] || utterance;
}

function catalogAsk(
  utterance: string,
  memory: DiscoverMemory | undefined,
  history: { role: string; text: string }[],
  shopQuery?: string,
  previous?: ConstraintSet
) {
  const cleaned = stripRecommend(utterance);
  if (looksLikeStore(utterance)) {
    const last = previous?.searchQuery?.trim() || memory?.lookingFor?.trim() || lastProductAsk(history);
    if (last) return shopUtterance(stripRecommend(last) || last, memory, shopQuery);
  }
  const followOn = isShopFollowUp(utterance) || /^(this|that|it|something|please)$/i.test(cleaned) || cleaned.length < 3;
  if (followOn) {
    if (previous?.searchQuery?.trim()) return previous.searchQuery.trim();
    if (memory?.lookingFor?.trim()) return memory.lookingFor.trim();
    const last = lastProductAsk(history);
    if (last) return shopUtterance(stripRecommend(last) || last, memory, shopQuery);
    if (shopQuery?.trim()) return shopUtterance(shopQuery, memory, shopQuery);
  }
  if (cleaned.length >= 3 && !/^(this|that|it|something|please)$/i.test(cleaned)) {
    return shopUtterance(cleaned, memory, shopQuery);
  }
  const lastUser = lastProductAsk(history);
  if (shopQuery?.trim()) return shopUtterance(cleaned || shopQuery, memory, shopQuery);
  return shopUtterance(
    lastUser || previous?.searchQuery || memory?.lookingFor || cleaned || utterance,
    memory,
    shopQuery
  );
}

export async function GET() {
  return NextResponse.json({
    hasServerKey: hasServerLlmKey(),
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body || typeof body.utterance !== "string" || body.utterance.trim() === "") {
      return NextResponse.json({ error: "Say something first." }, { status: 400 });
    }
    const utterance = body.utterance.trim();
    const persona = personalityById(typeof body.personalityId === "string" ? body.personalityId : "ava");
    const previous =
      body.previous && typeof body.previous === "object" ? (body.previous as ConstraintSet) : undefined;
    const history = asHistory(body.history);
    const memory =
      body.memory && typeof body.memory === "object" ? (body.memory as DiscoverMemory) : undefined;
    const apiKey = apiKeyFromRequest(req.headers);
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
      const clash =
        looksLikeShoes(utterance) && /\b(kurti|kurta|saree)\b/i.test(talked?.reply ?? "");
      const blendTalk =
        Boolean(talked?.reply && !clash && (talked.shop || wantsLiveCatalog(utterance))) &&
        !isShopFollowUp(utterance);
      return NextResponse.json({
        ...shopped,
        reply: blendTalk ? `${talked?.reply}\n\n${shopped.reply}` : shopped.reply,
        followUps: shopped.candidates.length > 0 ? shopped.followUps : talked?.followUps?.length ? talked.followUps : shopped.followUps,
        personalityId: persona.id,
        usedAI: Boolean(shopped.usedAI || llm),
      });
    }

    if (talked) {
      return NextResponse.json({
        reply: talked.reply,
        followUps:
          talked.followUps.length > 0 ? talked.followUps : persona.starters.slice(0, 3),
        candidates: [],
        personalityId: persona.id,
        usedAI: Boolean(llm),
        needsKey: !apiKey,
      });
    }

    const fallback = fallbackChatReply(persona.name, utterance, memory, !apiKey, history);
    return NextResponse.json({
      reply: fallback.reply,
      followUps: fallback.followUps,
      candidates: [],
      personalityId: persona.id,
      usedAI: false,
      needsKey: !apiKey,
    });
  } catch {
    return NextResponse.json({ error: "Chat didn’t go through." }, { status: 400 });
  }
}
