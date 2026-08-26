import type { ChatMessage } from "@/lib/domain/chat/message";
import { greetingFor, personalityById } from "@/lib/domain/chat/personalities";
import { activeThread, hasProfileHistory, type ShopStore } from "@/lib/domain/chat/store";
import { historyDepth, rememberedFacts } from "@/lib/application/chat/memory";
import { patchActiveThread } from "@/lib/infrastructure/persistence/shop-store";

export function greetingFromStore(store: ShopStore): ChatMessage {
  const persona = personalityById(activeThread(store)?.personalityId || store.lastPersonalityId);
  const greet = greetingFor(persona.id);
  const facts = rememberedFacts(store);
  const depth = historyDepth(store);
  if (facts.length === 0 && !store.profile.lookingFor) return greet;
  if (persona.id === "chatgpt") return greet;
  if (persona.id === "ava") {
    const preview = facts.slice(0, depth === "deep" ? 4 : 2).join(" · ");
    return {
      ...greet,
      id: "welcome",
      reply: preview
        ? `How can I help you today?\n\nI still have ${preview}. Ask me what to buy this week and I’ll rank from the whole history.`
        : greet.reply,
      followUps: persona.starters,
    };
  }
  const last = store.profile.lookingFor || store.profile.lastPicks[0]?.name;
  if (!last) return greet;
  return {
    ...greet,
    id: "welcome",
    reply: `Welcome back — I’m ${persona.name}. Last time we were on ${last}. Continue, or pick another personality.`,
    followUps: [last, ...persona.starters].filter((chip, index, all) => all.indexOf(chip) === index).slice(0, 4),
  };
}

export function withWelcomeIfNeeded(store: ShopStore): ShopStore {
  const current = activeThread(store);
  const empty = !current.messages.some((message) => message.role === "user");
  if (!empty || !hasProfileHistory(store)) return store;
  return patchActiveThread(store, { messages: [greetingFromStore(store)] });
}
