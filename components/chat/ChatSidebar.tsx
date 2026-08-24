"use client";

import { PanelLeft, Plus, Settings, Trash2 } from "lucide-react";
import { PERSONALITIES, personalityById } from "@/lib/chat/personalities";
import { isSeedId } from "@/lib/chat/seed-chats";
import { isEmptyThread, type ShopStore, type ShopThread } from "@/lib/chat/shop-memory";

type ChatSidebarProps = {
  store: ShopStore;
  open: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onSettings: () => void;
};

function listedThreads(store: ShopStore) {
  return [...store.threads]
    .filter((thread) => thread.id === store.activeId || !isEmptyThread(thread))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

function ChatRow({
  thread,
  active,
  onSelect,
  onDelete,
}: {
  thread: ShopThread;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const persona = personalityById(thread.personalityId);
  return (
    <div
      className={`group flex items-center rounded-lg ${
        active ? "bg-muted" : "hover:bg-muted/70"
      }`}
    >
      <button
        type="button"
        className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm text-foreground"
        onClick={onSelect}
      >
        <span className="block truncate">{thread.title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">
          {isSeedId(thread.id) ? `${persona.short} · history` : persona.short}
        </span>
      </button>
      <button
        type="button"
        className="mr-1 hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground group-hover:flex"
        aria-label={`Delete ${thread.title}`}
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function Section({
  label,
  threads,
  activeId,
  onSelect,
  onDelete,
}: {
  label: string;
  threads: ShopThread[];
  activeId: string;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  if (threads.length === 0) return null;
  return (
    <div className="mb-3">
      <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      {threads.map((thread) => (
        <ChatRow
          key={thread.id}
          thread={thread}
          active={thread.id === activeId}
          onSelect={() => onSelect(thread.id)}
          onDelete={() => onDelete(thread.id)}
        />
      ))}
    </div>
  );
}

export function ChatSidebar({
  store,
  open,
  onClose,
  onNewChat,
  onSelect,
  onDelete,
  onSettings,
}: ChatSidebarProps) {
  const threads = listedThreads(store);
  const grouped = PERSONALITIES.map((persona) => ({
    label: persona.short,
    threads: threads.filter((thread) => (thread.personalityId || "ava") === persona.id),
  })).filter((group) => group.threads.length > 0);
  const groupedIds = new Set(grouped.flatMap((group) => group.threads.map((thread) => thread.id)));
  const rest = threads.filter((thread) => !groupedIds.has(thread.id));

  return (
    <>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          aria-label="Close sidebar"
          onClick={onClose}
        />
      ) : null}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-full w-[260px] flex-col border-r border-border bg-[hsl(var(--sidebar))] transition-transform md:static md:z-0 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2 p-3">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted md:hidden"
            aria-label="Close sidebar"
            onClick={onClose}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-card text-sm font-medium hover:bg-muted"
            onClick={onNewChat}
          >
            <Plus className="h-4 w-4" />
            New chat
          </button>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {grouped.map((group) => (
            <Section
              key={group.label}
              label={group.label}
              threads={group.threads}
              activeId={store.activeId}
              onSelect={onSelect}
              onDelete={onDelete}
            />
          ))}
          <Section
            label="Your chats"
            threads={rest}
            activeId={store.activeId}
            onSelect={onSelect}
            onDelete={onDelete}
          />
        </nav>
        <div className="border-t border-border p-2">
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={onSettings}
          >
            <Settings className="h-4 w-4" />
            Gemini key
          </button>
        </div>
      </aside>
    </>
  );
}
