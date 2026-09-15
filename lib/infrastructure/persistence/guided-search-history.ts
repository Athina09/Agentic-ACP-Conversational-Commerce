/**
 * Browser-local history of completed guided product searches — same
 * persistence model as the old chat threads (localStorage, no account
 * system), so past searches survive a reload and are listed in the sidebar.
 *
 * Stores the full result outcome, not just the sessionId: guided-search
 * server sessions expire after 30 minutes (see
 * lib/application/product-conversation/search.ts), so re-fetching by id
 * later wouldn't work — the outcome itself is what's replayed.
 */

import type { ConversationSearchResponse } from "@/lib/infrastructure/http/product-conversation";

export type GuidedSearchHistoryEntry = {
  id: string;
  /** What the shopper searched for, for the sidebar label. */
  label: string;
  createdAt: number;
  outcome: ConversationSearchResponse;
};

const KEY = "acp-guided-search-history";
const MAX_ENTRIES = 30;

function read(): GuidedSearchHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(entries: GuidedSearchHistoryEntry[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* private mode / quota — history just won't persist this run */
  }
}

export function listGuidedSearchHistory(): GuidedSearchHistoryEntry[] {
  return read().sort((a, b) => b.createdAt - a.createdAt);
}

export function saveGuidedSearchHistory(outcome: ConversationSearchResponse): GuidedSearchHistoryEntry {
  const label =
    outcome.normalizedProductName?.trim() ||
    outcome.queries[0] ||
    "Search";
  const entry: GuidedSearchHistoryEntry = {
    id: outcome.sessionId,
    label,
    createdAt: Date.now(),
    outcome,
  };
  const existing = read().filter((item) => item.id !== entry.id);
  write([entry, ...existing]);
  return entry;
}

export function removeGuidedSearchHistory(id: string): GuidedSearchHistoryEntry[] {
  const next = read().filter((item) => item.id !== id);
  write(next);
  return next;
}

export function getGuidedSearchHistoryEntry(id: string): GuidedSearchHistoryEntry | undefined {
  return read().find((item) => item.id === id);
}
