"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/components/chat/types";
import { withWelcomeIfNeeded } from "@/lib/chat/greeting";
import { personalityById, type Personality } from "@/lib/chat/personalities";
import {
  EMPTY_GREETING,
  activeThread,
  deleteThread,
  loadShopStore,
  patchActiveThread,
  saveShopStore,
  selectThread,
  startNewThread,
  type ShopStore,
} from "@/lib/chat/shop-memory";
import { nextMessageId, withoutPlaceholders } from "@/lib/chat/thread-messages";

export function useShopStore() {
  const [store, setStore] = useState<ShopStore | null>(null);
  const storeRef = useRef<ShopStore | null>(null);

  useEffect(() => {
    const next = withWelcomeIfNeeded(loadShopStore());
    storeRef.current = next;
    setStore(next);
  }, []);

  useEffect(() => {
    if (!store) return;
    storeRef.current = store;
    saveShopStore(store);
  }, [store]);

  function commit(next: ShopStore) {
    storeRef.current = next;
    setStore(next);
    saveShopStore(next);
    return next;
  }

  function pushAssistant(patch: { reply?: string; error?: string; followUps?: string[] }) {
    if (!storeRef.current) return;
    commit(
      patchActiveThread(storeRef.current, {
        messages: [
          ...withoutPlaceholders(activeThread(storeRef.current).messages),
          { id: nextMessageId("bot"), role: "assistant", ...patch },
        ],
      })
    );
  }

  const active = store ? activeThread(store) : null;
  const messages: ChatMessage[] = active?.messages ?? [EMPTY_GREETING];
  const persona: Personality = personalityById(active?.personalityId || store?.lastPersonalityId);

  return {
    store,
    storeRef,
    active,
    messages,
    persona,
    commit,
    pushAssistant,
    newThread(personalityId?: string) {
      if (!storeRef.current) return;
      commit(startNewThread(storeRef.current, personalityId));
    },
    select(id: string) {
      if (!storeRef.current) return;
      commit(selectThread(storeRef.current, id));
    },
    remove(id: string) {
      if (!storeRef.current) return;
      commit(deleteThread(storeRef.current, id));
    },
  };
}
