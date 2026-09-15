import type { ChatMessage } from "@/lib/domain/chat/message";
import { greetingFor } from "@/lib/domain/chat/personalities";
import {
  activeThread,
  emptyThread,
  isEmptyThread,
  newThreadId,
  threadTitleFromMessages,
  type ShopPick,
  type ShopStore,
  type ShopThread,
} from "@/lib/domain/chat/store";
import { rememberTurn } from "@/lib/domain/shopping/profile";
import { isSeedId } from "@/lib/infrastructure/persistence/seed-chats";

export type { ShopPick, ShopProfile, ShopStore, ShopThread } from "@/lib/domain/chat/store";
export {
  EMPTY_GREETING,
  activeThread,
  chatCount,
  emptyThread,
  hasProfileHistory,
  isEmptyThread,
  threadTitleFromMessages,
  userTurnCount,
} from "@/lib/domain/chat/store";

const KEY = "acp-shop-memory-v3";
const LEGACY_KEY = "acp-shop-memory-v2";
const MAX_THREADS = 40;
const MAX_MESSAGES = 80;
const KEEP_DAYS = 90;

export function emptyStore(): ShopStore {
  const thread = emptyThread("ava");
  return {
    version: 3,
    seedVersion: 5,
    activeId: thread.id,
    lastPersonalityId: "ava",
    threads: [thread],
    profile: { lastPicks: [] },
  };
}

export function ensureSeeded(store: ShopStore): ShopStore {
  if ((store.seedVersion ?? 0) >= 5) return store;
  // Preserve user conversations; remove only untouched built-in examples.
  const threads = store.threads.filter((thread) =>
    !isSeedId(thread.id) || thread.messages.some((message) => message.id.startsWith("msg-"))
  );
  const retained = threads.length ? threads : [emptyThread("ava")];
  const hadExamples = store.threads.some((thread) => isSeedId(thread.id));
  return pruneStore({
    ...store,
    seedVersion: 5,
    threads: retained,
    activeId: retained.some((thread) => thread.id === store.activeId) ? store.activeId : retained[0].id,
    // Older seeded profiles cannot distinguish invented preferences from real ones.
    // Keep conversations, but start preference learning afresh for these profiles.
    profile: hadExamples ? { lastPicks: [] } : store.profile,
  });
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

function sanitizeThread(thread: ShopThread): ShopThread {
  return {
    ...thread,
    id: thread.id || newThreadId(),
    title: thread.title || "New chat",
    messages: Array.isArray(thread.messages) ? thread.messages : [],
    lastPicks: Array.isArray(thread.lastPicks) ? thread.lastPicks : [],
    updatedAt: typeof thread.updatedAt === "number" ? thread.updatedAt : Date.now(),
  };
}

function pruneStore(store: ShopStore): ShopStore {
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const threads = [...store.threads]
    .map(sanitizeThread)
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
      lastPicks: Array.isArray(store.profile?.lastPicks) ? store.profile.lastPicks.slice(0, 8) : [],
      purchases: Array.isArray(store.profile?.purchases) ? store.profile.purchases.slice(0, 20) : store.profile?.purchases,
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
      previous?: ShopThread["previous"];
      lastPicks?: ShopPick[];
      lastOrder?: string;
      lookingFor?: string;
      updatedAt?: number;
    };
    if (!parsed || !Array.isArray(parsed.messages)) return null;
    const thread: ShopThread = {
      id: newThreadId(),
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
  const signals = patch.signals !== undefined ? patch.signals : current.signals;
  const updated: ShopThread = {
    ...current,
    messages,
    previous,
    lastPicks,
    lookingFor,
    signals,
    title: threadTitleFromMessages(messages),
    updatedAt: Date.now(),
  };
  return pruneStore({
    ...store,
    threads: store.threads.map((thread) => (thread.id === current.id ? updated : thread)),
    profile: rememberTurn(
      {
        ...store.profile,
        lastOrder,
        lookingFor: lookingFor || store.profile.lookingFor,
        lastPicks: lastPicks.length > 0 ? lastPicks : store.profile.lastPicks,
        lastConstraints: previous ?? store.profile.lastConstraints,
      },
      {
        utterance: previous?.rawUtterance,
        constraints: previous,
        picks: lastPicks,
      }
    ),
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
      signals: undefined,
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

export function patchShopProfile(store: ShopStore, profile: ShopStore["profile"]): ShopStore {
  return pruneStore({ ...store, profile: { ...store.profile, ...profile } });
}

export function selectThread(store: ShopStore, id: string): ShopStore {
  if (!store.threads.some((thread) => thread.id === id)) return store;
  return { ...store, activeId: id };
}

export function deleteThread(store: ShopStore, id: string): ShopStore {
  const threads = store.threads.filter((thread) => thread.id !== id);
  if (threads.length === 0) {
    const fresh = emptyStore();
    return { ...fresh, profile: store.profile, lastPersonalityId: store.lastPersonalityId };
  }
  const activeId = store.activeId === id ? threads[0].id : store.activeId;
  return pruneStore({ ...store, activeId, threads });
}

/** Apply a response to its originating conversation without changing the selected chat. */
export function patchThread(store: ShopStore, threadId: string, patch: Parameters<typeof patchActiveThread>[1]): ShopStore {
  if (!store.threads.some((thread) => thread.id === threadId)) return store;
  const next = patchActiveThread({ ...store, activeId: threadId }, patch);
  return { ...next, activeId: store.activeId };
}
