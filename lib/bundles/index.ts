/**
 * Bundle Intelligence (app-native).
 *
 * One high-level request → a set of sub-categories → each filled from the app's
 * own discovery (`searchMerchantCatalog`) under an optional budget. Mirrors the
 * Python `shopping-assistant` Bundle Intelligence but runs inside Next so it can
 * also read the shopper's order history for "your usual groceries".
 *
 * No fabricated items: a category with no candidate (or nothing in budget)
 * comes back `status: "infeasible"` with `categoryFailed` set.
 */

import { randomUUID } from "crypto";
import { parseIntentHeuristic } from "@/lib/domain/shopping/intent";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";
import { landedCost } from "@/lib/domain/product-conversation/landed-cost";
import { checkoutSessionStore } from "@/lib/infrastructure/ucp/session-store";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import { getSessionStore } from "@/lib/infrastructure/store";
import type { Product } from "@/lib/domain/product";
import type { StoredCheckout } from "@/lib/domain/checkout/types";

export const BUNDLE_TEMPLATES: Record<string, string[]> = {
  outfit: ["top", "bottom", "footwear", "accessory"],
  travel: ["luggage", "toiletries kit", "travel adapter", "clothing"],
  college: ["backpack", "stationery", "laptop sleeve", "storage box"],
  gaming: ["gaming headset", "gaming mouse", "mechanical keyboard", "gaming chair"],
  home: ["kitchen essentials", "cleaning supplies", "storage basket", "home decor"],
  wedding: ["ethnic outfit", "footwear", "jewellery", "gift hamper"],
  festival: ["ethnic outfit", "festive decor", "sweets hamper", "gift box"],
  baby: ["baby clothes", "baby feeding", "diapers", "baby toys"],
  grocery: ["atta rice staples", "fresh vegetables", "milk dairy", "snacks namkeen"],
};

export type BundleItem = {
  id: string;
  category: string;
  title: string;
  price: number;
  landed: number;
  image_url?: string;
  merchant?: string;
  url?: string;
  rating?: number;
  eta?: string;
};

export type Bundle = {
  id: string;
  type: string;
  label: string;
  items: BundleItem[];
  total: number;
  status: "ok" | "infeasible";
  categoryFailed?: string;
  note?: string;
};

function toItem(category: string, p: Product): BundleItem {
  return {
    id: p.id,
    category,
    title: p.name,
    price: Math.round(p.price),
    landed: landedCost({ price: p.price, attributes: p.attributes ?? {} }).total,
    image_url: p.image_url || undefined,
    merchant: p.merchant || p.ships_from || undefined,
    url: p.productUrl || p.deeplink || undefined,
    rating: (p.review_count ?? 0) > 0 ? p.rating : undefined,
    eta: p.eta || (p.delivery_days ? `${p.delivery_days} day` : undefined),
  };
}

const PER_CATEGORY_TIMEOUT_MS = 6_500;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function candidatesFor(term: string): Promise<Product[]> {
  const base = parseIntentHeuristic(term);
  try {
    const { products } = await searchMerchantCatalog({
      ...base,
      searchQuery: term,
      category: base.category ?? undefined,
      requestedCount: 6,
      rawUtterance: term,
    });
    return products.filter((p) => p.stock !== 0 && p.price > 0);
  } catch {
    return [];
  }
}

/**
 * Greedy fill (same shape as the Python `optimize_basket`): per category take the
 * cheapest landed-cost option that still fits the remaining budget.
 */
export async function buildBundle(
  categories: string[],
  opts: { type?: string; label?: string; maxBudget?: number; note?: string } = {}
): Promise<Bundle> {
  const cats = categories.map((c) => c.trim()).filter(Boolean);
  const id = `bnd_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const hardLimit = opts.maxBudget && opts.maxBudget > 0 ? opts.maxBudget : Infinity;
  let remaining = hardLimit;

  const items: BundleItem[] = [];
  let total = 0;

  // Fetch every category's candidates at once — the discovery calls are the slow
  // part; running them in parallel makes a 4-category bundle ~1 search deep
  // instead of 4. Allocation below is pure in-memory.
  const lists = await Promise.all(
    cats.map((category) => withTimeout(candidatesFor(category), PER_CATEGORY_TIMEOUT_MS, [] as Product[]))
  );

  for (let i = 0; i < cats.length; i++) {
    const category = cats[i];
    const ranked = lists[i]
      .map((p) => ({ p, lc: landedCost({ price: p.price, attributes: p.attributes ?? {} }).total }))
      .sort((a, b) => a.lc - b.lc);
    const chosen = ranked.find((r) => r.lc <= remaining);
    if (!chosen) {
      return {
        id,
        type: opts.type ?? "custom",
        label: opts.label ?? "Custom bundle",
        items,
        total: Math.round(total),
        status: "infeasible",
        categoryFailed: category,
        note: opts.note,
      };
    }
    items.push(toItem(category, chosen.p));
    total += chosen.lc;
    remaining -= chosen.lc;
  }

  return {
    id,
    type: opts.type ?? "custom",
    label: opts.label ?? "Custom bundle",
    items,
    total: Math.round(total),
    status: "ok",
    note: opts.note,
  };
}

export async function buildTemplateBundle(
  type: string,
  maxBudget?: number
): Promise<Bundle> {
  const key = type.trim().toLowerCase();
  const categories = BUNDLE_TEMPLATES[key];
  if (!categories) {
    return {
      id: "bnd_none",
      type: key,
      label: key,
      items: [],
      total: 0,
      status: "infeasible",
      categoryFailed: `unknown bundle type "${type}"`,
    };
  }
  return buildBundle(categories, {
    type: key,
    label: `${key[0].toUpperCase()}${key.slice(1)} bundle`,
    maxBudget,
  });
}

const GROCERY_CATEGORIES = new Set(["grocery", "groceries", "food", "beverages", "snacks"]);
const GROCERY_MERCHANTS = /blinkit|zepto|swiggy|bigbasket|dmart|jiomart|instamart|grofers|blink/i;

const GROCERY_EXTRAS_KEY = "grocery-extras:self";

/** Extra items the shopper pinned onto "Your usual groceries" via the Edit button. */
export async function getGroceryExtras(): Promise<string[]> {
  try {
    const stored = await getSessionStore<string[]>().get(GROCERY_EXTRAS_KEY);
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

export async function setGroceryExtras(list: string[]): Promise<string[]> {
  const clean = Array.from(
    new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean))
  ).slice(0, 8);
  await getSessionStore<string[]>().set(GROCERY_EXTRAS_KEY, clean);
  return clean;
}

/**
 * "Your usual groceries" — re-order bundle from what the shopper has actually
 * bought before. Falls back to the standard grocery template when there's no
 * grocery history yet.
 */
export async function suggestGroceryBundle(maxBudget?: number): Promise<Bundle> {
  const store = checkoutSessionStore();
  const all: StoredCheckout[] =
    typeof store.values === "function"
      ? (await store.values()).filter((s) => s?.session)
      : [];

  const seen = new Set<string>();
  const pastTerms: string[] = [];
  for (const stored of all) {
    if (stored.session.status !== "completed" || stored.session.id.startsWith("chk_demo")) continue;
    for (const li of stored.session.line_items) {
      const cat = getProductById(li.item.id)?.category?.toLowerCase() ?? "";
      const merch = (getProductById(li.item.id)?.merchant ?? "").toLowerCase();
      const isGrocery = GROCERY_CATEGORIES.has(cat) || GROCERY_MERCHANTS.test(merch);
      if (!isGrocery) continue;
      const key = li.item.title.toLowerCase().replace(/\s+/g, " ").trim();
      if (seen.has(key)) continue;
      seen.add(key);
      pastTerms.push(li.item.title);
    }
  }

  const extras = await getGroceryExtras();

  if (pastTerms.length === 0 && extras.length === 0) {
    return buildBundle(BUNDLE_TEMPLATES.grocery, {
      type: "grocery",
      label: "Grocery bundle",
      maxBudget,
      note: "You haven't bought groceries here yet — this is a starter grocery basket. Use Edit to add items.",
    });
  }

  // Your own added items lead, then the re-order picks from past orders.
  const terms = Array.from(new Set([...extras, ...pastTerms])).slice(0, 8);
  const noteBits: string[] = [];
  if (pastTerms.length) noteBits.push(`${pastTerms.length} from past orders`);
  if (extras.length) noteBits.push(`${extras.length} you added`);

  return buildBundle(terms, {
    type: "grocery",
    label: "Your usual groceries",
    maxBudget,
    note: noteBits.length ? `Based on ${noteBits.join(" + ")}.` : undefined,
  });
}
