import type { ChatMessage } from "@/lib/domain/chat/message";
import { greetingFor, type PersonalityId } from "@/lib/domain/chat/personalities";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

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
  return Boolean(
    store.profile.lookingFor || store.profile.lastOrder || store.profile.lastPicks.length > 0
  );
}

export function activeThread(store: ShopStore) {
  return store.threads.find((thread) => thread.id === store.activeId) ?? store.threads[0];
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
