"use client";

import { useCallback, useEffect, useState } from "react";
import { PanelLeft, PanelLeftClose } from "lucide-react";
import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { SettingsDialog } from "@/components/chat/SettingsDialog";
import { ShoppingProfileDialog } from "@/components/chat/ShoppingProfileDialog";
import { ProductConversationApp } from "@/components/product-conversation/ProductConversationApp";
import { ResultsView } from "@/components/product-conversation/ResultsView";
import { useServerLlmKey } from "@/hooks/chat/use-server-llm-key";
import { useShopStore } from "@/hooks/chat/use-shop-store";
import {
  listGuidedSearchHistory,
  removeGuidedSearchHistory,
  type GuidedSearchHistoryEntry,
} from "@/lib/infrastructure/persistence/guided-search-history";

// Guided product search keeps its own session server-side, addressed by these
// sessionStorage keys (see hooks/product-conversation/use-product-conversation.ts) —
// duplicated here rather than importing internals, just to clear them on "New chat".
const GUIDED_SESSION_KEY = "acp-product-conversation-session";
const GUIDED_TRACE_KEY = "acp-product-conversation-trace";

export function ChatShell() {
  const shop = useShopStore();
  const hasServerKey = useServerLlmKey();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Desktop-only: the sidebar used to be permanently docked there with no way to
  // hide it (only the mobile drawer had a close control). Persisted so the choice
  // survives a reload instead of resetting every time.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    const stored = window.localStorage.getItem("chat-sidebar-collapsed");
    if (stored === "true") setSidebarCollapsed(true);
  }, []);
  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem("chat-sidebar-collapsed", String(next));
      return next;
    });
  }
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  // Bumped on "New chat" to force ProductConversationApp to remount fresh
  // instead of resuming whatever interview was left in sessionStorage.
  const [conversationKey, setConversationKey] = useState(0);
  const [history, setHistory] = useState<GuidedSearchHistoryEntry[]>([]);
  // Non-null when the sidebar's history list is being browsed instead of the
  // live interview — a read-only replay of that search's saved outcome.
  const [viewingHistoryId, setViewingHistoryId] = useState<string | null>(null);

  const refreshHistory = useCallback(() => {
    setHistory(listGuidedSearchHistory());
  }, []);
  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  function startNewGuidedChat() {
    try {
      window.sessionStorage.removeItem(GUIDED_SESSION_KEY);
      window.sessionStorage.removeItem(GUIDED_TRACE_KEY);
    } catch {
      /* private mode / quota — the remount below still gives a fresh UI */
    }
    setViewingHistoryId(null);
    setConversationKey((key) => key + 1);
    setSidebarOpen(false);
  }

  function exitHistoryView() {
    setViewingHistoryId(null);
    setConversationKey((key) => key + 1);
  }

  const viewingEntry = viewingHistoryId ? history.find((entry) => entry.id === viewingHistoryId) ?? null : null;

  return (
    <div className="flex h-full min-h-0 flex-1">
      <ChatSidebar
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        history={history}
        activeHistoryId={viewingHistoryId}
        onClose={() => setSidebarOpen(false)}
        onNewChat={startNewGuidedChat}
        onSelectHistory={(id) => {
          setViewingHistoryId(id);
          setSidebarOpen(false);
        }}
        onDeleteHistory={(id) => {
          setHistory(removeGuidedSearchHistory(id));
          if (viewingHistoryId === id) exitHistoryView();
        }}
        onSettings={() => setSettingsOpen(true)}
        onProfile={() => setProfileOpen(true)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
        <header className="flex h-12 shrink-0 items-center gap-1 px-2 md:px-3">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/70 hover:bg-muted md:hidden"
            aria-label="Open chats"
            onClick={() => setSidebarOpen(true)}
          >
            <PanelLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-foreground/70 hover:bg-muted md:flex"
            aria-label={sidebarCollapsed ? "Show chat history" : "Hide chat history"}
            aria-pressed={sidebarCollapsed}
            title={sidebarCollapsed ? "Show chat history" : "Hide chat history"}
            onClick={toggleSidebarCollapsed}
          >
            {sidebarCollapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
          <p className="truncate rounded-lg px-2 py-1 text-sm font-medium text-foreground">
            {viewingEntry ? `Past search: ${viewingEntry.label}` : "Guided product search"}
          </p>
        </header>
        {viewingEntry ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-2xl px-4 py-4">
              <ResultsView outcome={viewingEntry.outcome} onModify={exitHistoryView} onRetry={exitHistoryView} />
            </div>
          </div>
        ) : (
          <ProductConversationApp key={conversationKey} embedded onHistorySaved={refreshHistory} />
        )}
      </div>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} hasServerKey={hasServerKey} />
      <ShoppingProfileDialog
        open={profileOpen}
        onOpenChange={setProfileOpen}
        profile={shop.store.profile}
        onForget={() => shop.forgetPreferences()}
      />
    </div>
  );
}
