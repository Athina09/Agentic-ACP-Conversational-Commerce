import { discoverProducts } from "@/lib/application/shopping/discover";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { catalogAsk, asHistory } from "@/lib/application/chat/catalog-ask";
import {
  fallbackChatReply,
  isShopFollowUp,
  looksLikeShoes,
  wantsLiveCatalog,
} from "@/lib/domain/chat/history";
import { converseWithLlm } from "@/lib/application/chat/converse";
import { personalityById } from "@/lib/domain/chat/personalities";

import { isBundleRequest, parseBundleIntent } from "@/lib/agent/bundle-intent";
import { composeBundle } from "@/lib/agent/compose-bundle";
import { isReturnRequest, parseReturnIntent } from "@/lib/agent/return-intent";
import { createReturnRequest } from "@/lib/returns/process-return";
import { checkoutSessionStore } from "@/lib/infrastructure/ucp/session-store";
import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";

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

  if (isReturnRequest(utterance)) {
    const returnIntent = parseReturnIntent(utterance, {
      lastOrder: memory?.lastOrder,
    });

    if (returnIntent.needsClarification) {
      return {
        reply: returnIntent.clarificationPrompt || "Which order would you like to return or exchange?",
        followUps: ["Provide Order ID", "Shop instead"],
        candidates: [],
        personalityId: persona.id,
        usedAI: false,
      };
    }

    let session: UcpCheckoutSession | null = null;
    if (returnIntent.orderId) {
      const stored = await checkoutSessionStore().get(returnIntent.orderId);
      session = stored?.session ?? null;
    }

    if (!session && memory?.lastOrder) {
      const match = memory.lastOrder.match(/\b(chk_[a-zA-Z0-9_-]+)\b/i);
      if (match) {
        const stored = await checkoutSessionStore().get(match[1]);
        session = stored?.session ?? null;
        if (session) returnIntent.orderId = match[1];
      }
    }

    if (!session || !returnIntent.orderId) {
      return {
        reply: "I couldn't locate a completed order for this request. Please provide your Order ID (e.g. #chk_...).",
        followUps: ["Check order ID", "Shop instead"],
        candidates: [],
        personalityId: persona.id,
        usedAI: false,
      };
    }

    const itemId = returnIntent.itemId || session.line_items[0]?.item.id || session.line_items[0]?.id || "";

    const result = await createReturnRequest({
      orderId: returnIntent.orderId,
      itemId,
      reason: returnIntent.reason,
      type: returnIntent.type,
      exchangeDetails: returnIntent.exchangeDetails,
      session,
    });

    if (!result.request) {
      return {
        reply: `I checked your order #${returnIntent.orderId}, but this ${returnIntent.type} cannot be processed: ${result.error}`,
        followUps: ["Shop another item", "Contact support"],
        candidates: [],
        personalityId: persona.id,
        usedAI: false,
      };
    }

    const actionText = returnIntent.type === "exchange" ? "exchange" : "return";
    return {
      reply: `I've set up your ${actionText} request for Order #${returnIntent.orderId}. ${result.instructions}`,
      followUps: ["Track status", "Shop another item"],
      candidates: [],
      returnRequest: result.request,
      personalityId: persona.id,
      usedAI: true,
    };
  }

  if (isBundleRequest(utterance)) {
    const bundleConstraints = parseBundleIntent(utterance);
    if (bundleConstraints) {
      const bundle = await composeBundle(bundleConstraints);
      const totalStr = bundle.totalCost ? `₹${bundle.totalCost}` : "";
      const budgetStr = bundle.budgetMax ? ` within your ₹${bundle.budgetMax} budget` : "";
      return {
        reply: `I put together a complete ${bundleConstraints.occasion || "custom"} set for you${budgetStr} (Total: ${totalStr}):`,
        followUps: ["Checkout entire bundle", "Try another budget", "Show details"],
        candidates: bundle.items.map((i) => i.candidate),
        bundle,
        personalityId: persona.id,
        usedAI: true,
      };
    }
  }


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
    const clash = looksLikeShoes(utterance) && /\b(kurti|kurta|saree)\b/i.test(talked?.reply ?? "");
    const blendTalk =
      Boolean(talked?.reply && !clash && (talked.shop || wantsLiveCatalog(utterance))) &&
      !isShopFollowUp(utterance);
    return {
      ...shopped,
      reply: blendTalk ? `${talked?.reply}\n\n${shopped.reply}` : shopped.reply,
      followUps:
        shopped.candidates.length > 0
          ? shopped.followUps
          : talked?.followUps?.length
            ? talked.followUps
            : shopped.followUps,
      personalityId: persona.id,
      usedAI: Boolean(shopped.usedAI || llm),
    };
  }

  if (talked) {
    return {
      reply: talked.reply,
      followUps: talked.followUps.length > 0 ? talked.followUps : persona.starters.slice(0, 3),
      candidates: [],
      personalityId: persona.id,
      usedAI: Boolean(llm),
      needsKey: !apiKey,
    };
  }

  const fallback = fallbackChatReply(persona.name, utterance, memory, !apiKey, history);
  return {
    reply: fallback.reply,
    followUps: fallback.followUps,
    candidates: [],
    personalityId: persona.id,
    usedAI: false,
    needsKey: !apiKey,
  };
}
