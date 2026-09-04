import type { ChatMessage } from "@/lib/domain/chat/message";
import { greetingFor, type PersonalityId } from "@/lib/domain/chat/personalities";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { TurnSignals } from "@/lib/domain/chat/signals";

export type ShopPick = { id: string; name: string; price: number };

export type ShopPurchase = {
  id: string;
  name: string;
  price: number;
  at: number;
  brand?: string;
  category?: string;
};

export type ShopperPreferences = {
  brands: string[];
  sizes: string[];
  colors: string[];
  styles: string[];
  dislikes: string[];
  typicalBudget?: number;
  language?: string;
};

export type ShopThread = {
  id: string;
  title: string;
  personalityId?: PersonalityId | string;
  messages: ChatMessage[];
  previous?: ConstraintSet;
  lastPicks: ShopPick[];
  lookingFor?: string;
  signals?: TurnSignals;
  updatedAt: number;
};

export type ShopProfile = {
  lastOrder?: string;
  lookingFor?: string;
  lastPicks: ShopPick[];
  lastConstraints?: ConstraintSet;
  preferences?: ShopperPreferences;
  purchases?: ShopPurchase[];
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

export function newThreadId(prefix = "chat") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyThread(personalityId: string = "ava"): ShopThread {
  const greet = greetingFor(personalityId);
  return {
    id: newThreadId(),
    title: "New chat",
    personalityId,
    messages: [greet],
    lastPicks: [],
    updatedAt: Date.now(),
  };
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
  const prefs = store.profile.preferences;
  return Boolean(
    store.profile.lookingFor ||
      store.profile.lastOrder ||
      store.profile.lastPicks.length > 0 ||
      (store.profile.purchases?.length ?? 0) > 0 ||
      (prefs &&
        (prefs.brands.length > 0 ||
          prefs.dislikes.length > 0 ||
          prefs.colors.length > 0 ||
          prefs.sizes.length > 0))
  );
}

export function activeThread(store: ShopStore) {
  const thread = store.threads.find((row) => row.id === store.activeId) ?? store.threads[0];
  if (!thread) return emptyThread(store.lastPersonalityId || "ava");
  return {
    ...thread,
    messages: Array.isArray(thread.messages) ? thread.messages : [],
    lastPicks: Array.isArray(thread.lastPicks) ? thread.lastPicks : [],
  };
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
