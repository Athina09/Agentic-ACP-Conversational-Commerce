/**
 * Saved custom bundles — a named category list the shopper keeps around and
 * rebuilds on demand, shown next to "Your usual groceries".
 *
 * Persisted in the session KV store (in-memory unless Upstash), one array under
 * a fixed key since there is no auth.
 */

import { randomUUID } from "crypto";
import { getSessionStore } from "@/lib/infrastructure/store";

export type SavedBundle = {
  id: string;
  name: string;
  categories: string[];
  maxBudget?: number;
  createdAt: number;
};

const KEY = "saved-bundles:self";
const MAX_SAVED = 20;

export async function listSavedBundles(): Promise<SavedBundle[]> {
  try {
    const stored = await getSessionStore<SavedBundle[]>().get(KEY);
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

export async function saveBundle(input: {
  name: string;
  categories: string[];
  maxBudget?: number;
}): Promise<SavedBundle[]> {
  const name = input.name.trim().slice(0, 60);
  const categories = input.categories.map((c) => String(c).trim().toLowerCase()).filter(Boolean).slice(0, 8);
  if (!name || categories.length === 0) {
    throw new Error("A saved bundle needs a name and at least one category.");
  }

  const list = await listSavedBundles();
  const entry: SavedBundle = {
    id: `sb_${randomUUID().replace(/-/g, "").slice(0, 10)}`,
    name,
    categories,
    maxBudget: input.maxBudget && input.maxBudget > 0 ? Math.round(input.maxBudget) : undefined,
    createdAt: Date.now(),
  };
  // Same name → replace it rather than duplicate.
  const next = [entry, ...list.filter((b) => b.name.toLowerCase() !== name.toLowerCase())].slice(0, MAX_SAVED);
  await getSessionStore<SavedBundle[]>().set(KEY, next);
  return next;
}

export async function deleteSavedBundle(id: string): Promise<SavedBundle[]> {
  const next = (await listSavedBundles()).filter((b) => b.id !== id);
  await getSessionStore<SavedBundle[]>().set(KEY, next);
  return next;
}
