"use client";

import { Boxes, Package, PanelLeft, Settings, Shirt, Sparkles, SquarePen, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type ChatSidebarProps = {
  open: boolean;
  /** Desktop-only hide, independent of `open` (which is the mobile drawer). */
  collapsed?: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSettings: () => void;
  onProfile?: () => void;
};

export function ChatSidebar({
  open,
  collapsed = false,
  onClose,
  onNewChat,
  onSettings,
  onProfile,
}: ChatSidebarProps) {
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
          <p className="px-2.5 pb-1 pt-3 text-[11px] text-muted-foreground">
            Every chat is a guided product search — answer a few quick questions and get ranked picks.
          </p>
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
