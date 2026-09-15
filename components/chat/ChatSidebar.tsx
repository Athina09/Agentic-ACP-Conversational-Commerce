"use client";

import { Boxes, Package, PanelLeft, Settings, Shirt, Sparkles, SquarePen, Trash2, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { PERSONALITIES, personalityById } from "@/lib/domain/chat/personalities";
import { isSeedId } from "@/lib/infrastructure/persistence/seed-chats";
import { isEmptyThread, type ShopStore, type ShopThread } from "@/lib/domain/chat/store";

type ChatSidebarProps = {
  store: ShopStore;
  open: boolean;
  /** Desktop-only hide, independent of `open` (which is the mobile drawer). */
  collapsed?: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onSettings: () => void;
  onProfile?: () => void;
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
        active ? "bg-[#ececec]" : "hover:bg-[#f0f0f0]"
      }`}
    >
      <button
        type="button"
        className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-sm text-foreground"
        onClick={onSelect}
      >
        <span className="block truncate">{thread.title}</span>
      </button>
      <button
        type="button"
        className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground md:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
        aria-label={`Delete ${thread.title}`}
        title={isSeedId(thread.id) ? persona.short : "Delete chat"}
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
    <div className="mb-1">
      <p className="px-2.5 pb-1 pt-3 text-[11px] text-muted-foreground">{label}</p>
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
  collapsed = false,
  onClose,
  onNewChat,
  onSelect,
  onDelete,
  onSettings,
  onProfile,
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
          className="fixed inset-0 z-30 bg-black/20 md:hidden"
          aria-label="Close sidebar"
          onClick={onClose}
        />
      ) : null}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex h-full w-[260px] flex-col overflow-hidden bg-[#f9f9f9] transition-[transform,width] duration-200",
          "md:static md:z-0 md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
          collapsed ? "md:w-0" : "md:w-[260px]"
        )}
      >
        <div className="flex items-center gap-1 p-2">
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-foreground/70 hover:bg-[#ececec] md:hidden"
            aria-label="Close sidebar"
            onClick={onClose}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="flex h-10 flex-1 items-center gap-2 rounded-lg px-2.5 text-sm text-foreground hover:bg-[#ececec]"
            onClick={onNewChat}
          >
            <SquarePen className="h-4 w-4" />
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
        <div className="space-y-0.5 p-2">
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-foreground hover:bg-[#ececec]"
            onClick={onProfile}
          >
            <UserRound className="h-4 w-4" />
            Shopping profile
          </button>
          <Link
            href="/orders"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-foreground hover:bg-[#ececec]"
            onClick={onClose}
          >
            <Package className="h-4 w-4" />
            My Orders
          </Link>
          <Link
            href="/bundles"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-foreground hover:bg-[#ececec]"
            onClick={onClose}
          >
            <Boxes className="h-4 w-4" />
            Bundles
          </Link>
          <Link
            href="/spend"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-foreground hover:bg-[#ececec]"
            onClick={onClose}
          >
            <Wallet className="h-4 w-4" />
            Spend &amp; budget
          </Link>
          <Link
            href="/fitting-room"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-foreground hover:bg-[#ececec]"
            onClick={onClose}
          >
            <Shirt className="h-4 w-4" />
            Fitting room
          </Link>
          <Link
            href="/cosmetics-room"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-foreground hover:bg-[#ececec]"
            onClick={onClose}
          >
            <Sparkles className="h-4 w-4" />
            Cosmetics room
          </Link>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-foreground hover:bg-[#ececec]"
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
