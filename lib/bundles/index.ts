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
  grocery: [
    "atta rice staples",
    "dal pulses",
    "cooking oil ghee",
    "onion potato tomato",
    "fresh fruits",
    "milk dairy",
    "eggs",
    "bread bakery",
    "snacks namkeen",
    "biscuits cookies",
    "tea coffee",
    "spices masala",
    "soap shampoo",
    "cleaning supplies detergent",
    "beverages juice",
  ],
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

// Categories run fully in parallel (see buildBundle below), each doing a full
// multi-provider discovery fan-out (Quick Commerce, SerpApi, scrape). With only
// a handful of categories 6.5s was enough; a bigger bundle (many categories at
// once) contends harder for the same rate-limited backends and most calls
// timed out empty at that ceiling — verified live: a 15-category grocery
// bundle filled only 1 item at 6.5s. 15s gives real headroom without changing
// total latency much, since every category still runs at once.
const PER_CATEGORY_TIMEOUT_MS = 15_000;
// How many categories' discovery calls run at once — see the comment at the
// call site in buildBundle for why this isn't unbounded.
const CATEGORY_CONCURRENCY = 2;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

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

  // Run discovery concurrently, but capped — not full Promise.all. Verified live:
  // firing all categories of a 15-category grocery bundle at once overwhelmed
  // Quick Commerce's per-key rate limiting and most calls came back empty at the
  // timeout, even though every category resolves fine (with real products) when
  // requested on its own. A small batch size keeps the speed win for a short
  // bundle (outfit's 4 categories still run in one batch) while letting a big
  // one actually succeed instead of racing itself into empty results.
  const lists = await mapWithConcurrency(cats, CATEGORY_CONCURRENCY, (category) =>
    withTimeout(candidatesFor(category), PER_CATEGORY_TIMEOUT_MS, [] as Product[])
  );

  // A category with no candidate (or nothing left in budget) is skipped, not a
  // reason to throw away every other category already filled — a bundle with
  // many categories (a "big" grocery bundle, say) would otherwise go entirely
  // empty over one weak category near the front of the list.
  const failed: string[] = [];
  for (let i = 0; i < cats.length; i++) {
    const category = cats[i];
    const ranked = lists[i]
      .map((p) => ({ p, lc: landedCost({ price: p.price, attributes: p.attributes ?? {} }).total }))
      .sort((a, b) => a.lc - b.lc);
    const chosen = ranked.find((r) => r.lc <= remaining);
    if (!chosen) {
      failed.push(category);
      continue;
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
    // "ok" only when every category was filled — any miss still returns every
    // item that *did* fill (the UI already shows "Couldn't fill X. The items
    // below fit." for this), rather than discarding a big bundle over one gap.
    status: failed.length === 0 ? "ok" : "infeasible",
    categoryFailed: failed.length > 0 ? failed.join(", ") : undefined,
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
