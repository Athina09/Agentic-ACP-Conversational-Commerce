"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/domain/chat/message";
import { withWelcomeIfNeeded } from "@/lib/application/chat/greeting";
import { personalityById, type Personality } from "@/lib/domain/chat/personalities";
import { EMPTY_GREETING, activeThread, type ShopStore } from "@/lib/domain/chat/store";
import {
  deleteThread,
  emptyStore,
  loadShopStore,
  patchActiveThread,
  patchShopProfile,
  saveShopStore,
  selectThread,
  startNewThread,
} from "@/lib/infrastructure/persistence/shop-store";
import { emptyPreferences } from "@/lib/domain/shopping/profile";
import { nextMessageId, withoutPlaceholders } from "@/lib/domain/chat/thread-messages";

function bootStore(): ShopStore {
  try {
    return withWelcomeIfNeeded(loadShopStore());
  } catch (err) {
    console.error("[acp] shop store failed to load; resetting", err);
    try {
      window.localStorage.removeItem("acp-shop-memory-v3");
      window.localStorage.removeItem("acp-shop-memory-v2");
    } catch {
      /* ignore */
    }
    try {
      return withWelcomeIfNeeded(emptyStore());
    } catch {
      return emptyStore();
    }
  }
}

/** Deterministic shell used for SSR + first client paint (no Date.now / random). */
function placeholderStore(): ShopStore {
  return {
    version: 3,
    seedVersion: 0,
    activeId: "boot",
    lastPersonalityId: "ava",
    threads: [
      {
        id: "boot",
        title: "New chat",
        personalityId: "ava",
        messages: [EMPTY_GREETING],
        lastPicks: [],
        updatedAt: 0,
      },
    ],
    profile: { lastPicks: [] },
  };
}

export function useShopStore() {
  // Stable placeholder on server + first client paint (avoids hydration mismatch and blank "Loading" shell).
  // Replace with localStorage after mount.
  const [store, setStore] = useState<ShopStore>(placeholderStore);
  const [ready, setReady] = useState(false);
  const storeRef = useRef<ShopStore>(store);

  useEffect(() => {
    let next: ShopStore;
    try {
      next = bootStore();
    } catch (err) {
      console.error("[acp] shop store boot failed", err);
      next = placeholderStore();
    }
    storeRef.current = next;
    setStore(next);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    storeRef.current = store;
    try {
      saveShopStore(store);
    } catch {
      /* ignore quota / private mode */
    }
  }, [store, ready]);

  function commit(next: ShopStore) {
    storeRef.current = next;
    setStore(next);
    try {
      saveShopStore(next);
    } catch {
      /* ignore */
    }
    return next;
  }

  function pushAssistant(patch: { reply?: string; error?: string; followUps?: string[] }) {
    commit(
      patchActiveThread(storeRef.current, {
        messages: [
          ...withoutPlaceholders(activeThread(storeRef.current).messages),
          { id: nextMessageId("bot"), role: "assistant", ...patch },
        ],
      })
    );
  }

  const active = activeThread(store);
  const messages: ChatMessage[] = active.messages.length > 0 ? active.messages : [EMPTY_GREETING];
  const persona: Personality = personalityById(active.personalityId || store.lastPersonalityId);

  return {
    store,
    storeRef,
    active,
    messages,
    persona,
    commit,
    pushAssistant,
    newThread(personalityId?: string) {
      commit(startNewThread(storeRef.current, personalityId));
    },
    select(id: string) {
      commit(selectThread(storeRef.current, id));
    },
    remove(id: string) {
      commit(deleteThread(storeRef.current, id));
    },
    forgetPreferences() {
      const live = storeRef.current;
      commit(
        patchShopProfile(live, {
          ...live.profile,
          preferences: emptyPreferences(),
        })
      );
    },
  };
}
