import type { Candidate } from "@/lib/domain/shopping/candidates";
import { inferTaste } from "@/lib/domain/shopping/taste";
import {
  depthFromTurns,
  historyWindowFor,
  isNoiseFact,
  looksLikeMilk,
  looksLikePhone,
  looksLikeShoes,
  type HistoryDepth,
} from "@/lib/domain/chat/history";
import {
  activeThread,
  chatCount,
  isEmptyThread,
  userTurnCount,
  type ShopStore,
} from "@/lib/domain/chat/store";
import type { ChatMessage } from "@/lib/domain/chat/message";

export function historyDepth(store: ShopStore): HistoryDepth {
  return depthFromTurns(userTurnCount(store), chatCount(store));
}

export function historyWindow(store: ShopStore) {
  return historyWindowFor(historyDepth(store));
}

export function rememberedFacts(store: ShopStore) {
  const depth = historyDepth(store);
  const limit = depth === "deep" ? 8 : depth === "growing" ? 5 : depth === "warming" ? 3 : 2;
  const facts: string[] = [];
  if (store.profile.lastOrder) facts.push(`Last order: ${store.profile.lastOrder}`);
  if (store.profile.lookingFor) facts.push(store.profile.lookingFor);
  for (const thread of [...store.threads].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (isEmptyThread(thread)) continue;
    if (thread.lookingFor) facts.push(thread.lookingFor);
    else if (thread.title && thread.title !== "New chat") facts.push(thread.title);
  }
  const unique = Array.from(new Set(facts.filter((fact) => fact && !isNoiseFact(fact))));
  return unique.slice(0, limit);
}

function lastLine(messages: ChatMessage[], role: "user" | "assistant") {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (role === "user" && message.role === "user") return message.text;
    if (role === "assistant" && message.role === "assistant") return message.reply;
  }
  return undefined;
}

export function memoryNotes(store: ShopStore | null) {
  if (!store) return undefined;
  const current = activeThread(store);
  const filled = store.threads
    .filter((thread) => !isEmptyThread(thread))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const pastChats = filled
    .filter((thread) => thread.id !== store.activeId)
    .slice(0, 10)
    .map((thread) => thread.title);
  const userUtterances = store.threads.flatMap((thread) =>
    thread.messages.flatMap((message) => (message.role === "user" ? [message.text] : []))
  );
  const lastPicks = current?.lastPicks.length ? current.lastPicks : store.profile.lastPicks;
  const taste = inferTaste({
    userUtterances,
    lookingFor: current?.lookingFor || store.profile.lookingFor,
    lastPicks,
    lastOrder: store.profile.lastOrder,
    pastChats,
    lastConstraints: current?.previous ?? store.profile.lastConstraints,
  });
  const depth = historyDepth(store);
  const pickLimit = depth === "deep" ? 6 : 4;
  return {
    lookingFor: taste.lookingFor,
    lastPicks: lastPicks.map((pick) => `${pick.name} at ₹${pick.price}`).slice(0, pickLimit),
    lastOrder: store.profile.lastOrder,
    pastChats,
    typicalBudget: taste.typicalBudget,
    brands: taste.brands,
    likesValue: taste.likesValue,
    likesSpeed: taste.likesSpeed,
    occasions: taste.occasions,
    nouns: taste.nouns,
    wantsEveryday: taste.wantsEveryday,
    depth,
    historyTurns: userTurnCount(store),
    facts: rememberedFacts(store),
    snippets: filled.slice(0, depth === "deep" ? 6 : 4).map((thread) => ({
      personality: thread.personalityId || "ava",
      title: thread.title,
      lookingFor: thread.lookingFor,
      lastUser: lastLine(thread.messages, "user")?.slice(0, 140),
      lastAssistant: lastLine(thread.messages, "assistant")?.slice(0, 180),
    })),
    conversations: filled.slice(0, 10).map((thread) => ({
      personality: thread.personalityId || "ava",
      title: thread.title,
      lookingFor: thread.lookingFor,
    })),
    recentPicks: lastPicks.slice(0, 5).map((pick) => ({
      id: pick.id,
      name: pick.name,
      price: pick.price,
    })),
    excludedBrands: current?.signals?.hard_constraints.exclude,
    colors: current?.signals?.soft_signals.style_words,
    signals: current?.signals,
  };
}

export function picksFromCandidates(candidates: Candidate[]) {
  return candidates.slice(0, 12).map((candidate) => ({
    id: candidate.product.id,
    name: candidate.product.name,
    price: candidate.product.price,
  }));
}

export function looksLikeContinuing(utterance: string) {
  const text = utterance.trim().toLowerCase();
  return /^(same as last time|same|again|cheaper|something cheaper|something better|better|sasta|the (first|second|other) one|that one|this one|those|that|this|it|them|compare|compare these|what suits me|suits me|need it faster|faster from|delivery by|deliver by|need it by)\b/.test(
    text
  );
}

export function followUpConstraints(store: ShopStore, utterance: string) {
  if (looksLikeShoes(utterance) || looksLikeMilk(utterance) || looksLikePhone(utterance)) return undefined;
  if (/\b(bodycon|dress)\b/i.test(utterance) && !/\bkurtis?\b/i.test(utterance)) return undefined;
  const current = activeThread(store);
  if (current?.previous) return current.previous;
  if (looksLikeContinuing(utterance)) return store.profile.lastConstraints;
  return undefined;
}
