import type { ChatMessage } from "@/components/chat/types";
import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { inferTaste } from "@/lib/agent/taste";
import { depthFromTurns, historyWindowFor, isNoiseFact, looksLikeShoes, looksLikeMilk, type HistoryDepth } from "@/lib/chat/history-talk";
import { greetingFor, type PersonalityId } from "@/lib/chat/personalities";
import { SEED_VERSION, allSeedThreads, avaSeedProfile } from "@/lib/chat/seed-chats";

const KEY = "acp-shop-memory-v3";
const LEGACY_KEY = "acp-shop-memory-v2";
const MAX_THREADS = 40;
const MAX_MESSAGES = 80;
const KEEP_DAYS = 90;

export type ShopPick = { id: string; name: string; price: number };

export type ShopThread = {
  id: string;
  title: string;
  personalityId?: PersonalityId | string;
  messages: ChatMessage[];
  previous?: ConstraintSet;
  lastPicks: ShopPick[];
  lookingFor?: string;
  updatedAt: number;
};

export type ShopProfile = {
  lastOrder?: string;
  lookingFor?: string;
  lastPicks: ShopPick[];
  lastConstraints?: ConstraintSet;
};

export type ShopStore = {
  version: 3;
  seedVersion?: number;
  activeId: string;
  lastPersonalityId?: string;
  threads: ShopThread[];
  profile: ShopProfile;
};

export const EMPTY_GREETING: ChatMessage = greetingFor("ava");

function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyThread(personalityId: string = "ava"): ShopThread {
  const greet = greetingFor(personalityId);
  return {
    id: newId("chat"),
    title: "New chat",
    personalityId,
    messages: [greet],
    lastPicks: [],
    updatedAt: Date.now(),
  };
}

export function emptyStore(): ShopStore {
  const thread = emptyThread("ava");
  return {
    version: 3,
    seedVersion: SEED_VERSION,
    activeId: thread.id,
    lastPersonalityId: "ava",
    threads: [thread, ...allSeedThreads()],
    profile: avaSeedProfile(),
  };
}

export function ensureSeeded(store: ShopStore): ShopStore {
  const incoming = allSeedThreads().filter(
    (seed) => !store.threads.some((thread) => thread.id === seed.id)
  );
  if ((store.seedVersion ?? 0) >= SEED_VERSION && incoming.length === 0) return store;
  const seeded = avaSeedProfile();
  return pruneStore({
    ...store,
    seedVersion: SEED_VERSION,
    lastPersonalityId: store.lastPersonalityId || "ava",
    threads: incoming.length > 0 ? [...store.threads, ...incoming] : store.threads,
    profile: {
      lastOrder: store.profile.lastOrder || seeded.lastOrder,
      lookingFor: store.profile.lookingFor || seeded.lookingFor,
      lastPicks: store.profile.lastPicks.length > 0 ? store.profile.lastPicks : seeded.lastPicks,
      lastConstraints: store.profile.lastConstraints || seeded.lastConstraints,
    },
  });
}

export function threadTitleFromMessages(messages: ChatMessage[]) {
  const firstUser = messages.find((message) => message.role === "user");
  if (!firstUser || firstUser.role !== "user") return "New chat";
  const title = firstUser.text.replace(/\s+/g, " ").trim();
  return title.length > 42 ? `${title.slice(0, 39).trim()}…` : title;
}

export function isEmptyThread(thread: ShopThread) {
  return !thread.messages.some((message) => message.role === "user");
}

export function hasProfileHistory(store: ShopStore) {
  return Boolean(
    store.profile.lookingFor || store.profile.lastOrder || store.profile.lastPicks.length > 0
  );
}

export function activeThread(store: ShopStore) {
  return store.threads.find((thread) => thread.id === store.activeId) ?? store.threads[0];
}

function compactMessages(messages: ChatMessage[], keepLoading = false) {
  const kept = (keepLoading ? messages : messages.filter((message) => message.role !== "loading")).slice(
    -MAX_MESSAGES
  );
  return kept.map((message) => {
    if (message.role !== "assistant" || !message.candidates) return message;
    return { ...message, candidates: message.candidates.slice(0, 6) };
  });
}

function pruneStore(store: ShopStore): ShopStore {
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const threads = [...store.threads]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter((thread, index) => index === 0 || thread.updatedAt >= cutoff || thread.id === store.activeId)
    .slice(0, MAX_THREADS)
    .map((thread) => ({
      ...thread,
      personalityId: thread.personalityId || "shop",
      messages: compactMessages(thread.messages, true),
      lastPicks: thread.lastPicks.slice(0, 4),
    }));
  const activeId = threads.some((thread) => thread.id === store.activeId)
    ? store.activeId
    : threads[0]?.id ?? emptyThread().id;
  return {
    ...store,
    version: 3,
    activeId,
    threads: threads.length > 0 ? threads : [emptyThread()],
    profile: {
      ...store.profile,
      lastPicks: store.profile.lastPicks.slice(0, 4),
    },
  };
}

function readRaw(key: string) {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(value: string) {
  window.localStorage.setItem(KEY, value);
  window.localStorage.removeItem(LEGACY_KEY);
}

function migrateLegacy(): ShopStore | null {
  const raw = readRaw(LEGACY_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      messages?: ChatMessage[];
      previous?: ConstraintSet;
      lastPicks?: ShopPick[];
      lastOrder?: string;
      lookingFor?: string;
      updatedAt?: number;
    };
    if (!parsed || !Array.isArray(parsed.messages)) return null;
    const thread: ShopThread = {
      id: newId("chat"),
      title: threadTitleFromMessages(parsed.messages),
      messages: compactMessages(parsed.messages),
      previous: parsed.previous,
      lastPicks: parsed.lastPicks ?? [],
      lookingFor: parsed.lookingFor,
      updatedAt: parsed.updatedAt ?? Date.now(),
    };
    return pruneStore({
      version: 3,
      activeId: thread.id,
      threads: [thread],
      profile: {
        lastOrder: parsed.lastOrder,
        lookingFor: parsed.lookingFor,
        lastPicks: parsed.lastPicks ?? [],
        lastConstraints: parsed.previous,
      },
    });
  } catch {
    return null;
  }
}

export function loadShopStore(): ShopStore {
  const raw = readRaw(KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as ShopStore;
      if (parsed?.version === 3 && Array.isArray(parsed.threads) && parsed.threads.length > 0) {
        return ensureSeeded(
          pruneStore({
            ...parsed,
            profile: parsed.profile ?? { lastPicks: [] },
          })
        );
      }
    } catch {
      /* fall through */
    }
  }
  return ensureSeeded(migrateLegacy() ?? emptyStore());
}

export function saveShopStore(store: ShopStore) {
  if (typeof window === "undefined") return;
  const next = pruneStore(store);
  const persisted: ShopStore = {
    ...next,
    threads: next.threads.map((thread) => ({
      ...thread,
      messages: compactMessages(thread.messages, false),
    })),
  };
  const payload = JSON.stringify(persisted);
  try {
    writeRaw(payload);
  } catch {
    const slim: ShopStore = {
      ...next,
      threads: next.threads.map((thread, index) =>
        index < 8
          ? thread
          : {
              ...thread,
              messages: thread.messages.map((message) =>
                message.role === "assistant" ? { ...message, candidates: undefined } : message
              ),
            }
      ),
    };
    try {
      writeRaw(JSON.stringify(slim));
    } catch {
      /* ignore quota */
    }
  }
}

export function patchActiveThread(
  store: ShopStore,
  patch: Partial<Omit<ShopThread, "id">> & { lastOrder?: string }
): ShopStore {
  const current = activeThread(store);
  if (!current) return store;
  const messages = compactMessages(patch.messages ?? current.messages, true);
  const lookingFor = patch.lookingFor ?? current.lookingFor;
  const lastPicks = patch.lastPicks ?? current.lastPicks;
  const previous = patch.previous ?? current.previous;
  const lastOrder = patch.lastOrder ?? store.profile.lastOrder;
  const updated: ShopThread = {
    ...current,
    messages,
    previous,
    lastPicks,
    lookingFor,
    title: threadTitleFromMessages(messages),
    updatedAt: Date.now(),
  };
  return pruneStore({
    ...store,
    threads: store.threads.map((thread) => (thread.id === current.id ? updated : thread)),
    profile: {
      lastOrder,
      lookingFor: lookingFor || store.profile.lookingFor,
      lastPicks: lastPicks.length > 0 ? lastPicks : store.profile.lastPicks,
      lastConstraints: previous ?? store.profile.lastConstraints,
    },
  });
}

export function startNewThread(store: ShopStore, personalityId?: string): ShopStore {
  const persona = personalityId || store.lastPersonalityId || "ava";
  const current = activeThread(store);
  if (current && isEmptyThread(current)) {
    const greet = greetingFor(persona);
    const updated: ShopThread = {
      ...current,
      personalityId: persona,
      messages: [greet],
      previous: undefined,
      lastPicks: [],
      lookingFor: undefined,
      title: "New chat",
      updatedAt: Date.now(),
    };
    return {
      ...store,
      lastPersonalityId: persona,
      activeId: current.id,
      threads: store.threads.map((thread) => (thread.id === current.id ? updated : thread)),
    };
  }
  const thread = emptyThread(persona);
  return pruneStore({
    ...store,
    lastPersonalityId: persona,
    activeId: thread.id,
    threads: [thread, ...store.threads],
  });
}

export function selectThread(store: ShopStore, id: string): ShopStore {
  if (!store.threads.some((thread) => thread.id === id)) return store;
  return { ...store, activeId: id };
}

export function deleteThread(store: ShopStore, id: string): ShopStore {
  const threads = store.threads.filter((thread) => thread.id !== id);
  if (threads.length === 0) return emptyStore();
  const activeId = store.activeId === id ? threads[0].id : store.activeId;
  return pruneStore({ ...store, activeId, threads });
}

export function userTurnCount(store: ShopStore) {
  return store.threads.reduce(
    (count, thread) => count + thread.messages.filter((message) => message.role === "user").length,
    0
  );
}

export function chatCount(store: ShopStore) {
  return store.threads.filter((thread) => !isEmptyThread(thread)).length;
}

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
  };
}

export function picksFromCandidates(candidates: Candidate[]) {
  return candidates.slice(0, 4).map((candidate) => ({
    id: candidate.product.id,
    name: candidate.product.name,
    price: candidate.product.price,
  }));
}

export function followUpConstraints(store: ShopStore, utterance: string) {
  if (looksLikeShoes(utterance) || looksLikeMilk(utterance)) return undefined;
  if (/\b(bodycon|dress)\b/i.test(utterance) && !/\bkurtis?\b/i.test(utterance)) return undefined;
  const current = activeThread(store);
  if (current?.previous) return current.previous;
  if (looksLikeContinuing(utterance)) return store.profile.lastConstraints;
  return undefined;
}

export function looksLikeContinuing(utterance: string) {
  const text = utterance.trim().toLowerCase();
  return /^(same as last time|same|again|cheaper|something cheaper|something better|better|sasta|the (first|second|other) one|that one|this one|those|that|this|it|them|compare|compare these|what suits me|suits me|need it faster|faster from|delivery by|deliver by|need it by)\b/.test(
    text
  );
}
