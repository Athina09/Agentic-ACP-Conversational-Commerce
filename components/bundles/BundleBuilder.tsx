/* eslint-disable @next/next/no-img-element */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, RefreshCw, ShoppingBag, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/domain/market";
import type { Product } from "@/lib/domain/product";
import { useGuidedCheckout } from "@/hooks/product-conversation/use-guided-checkout";
import { GuidedCheckoutDialog } from "@/components/product-conversation/GuidedCheckoutDialog";
import { BudgetTracker } from "@/components/spend/BudgetTracker";

type BundleItem = {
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
type Bundle = {
  id: string;
  type: string;
  label: string;
  items: BundleItem[];
  total: number;
  status: "ok" | "infeasible";
  categoryFailed?: string;
  note?: string;
};

const TEMPLATE_ICON: Record<string, string> = {
  outfit: "👕", travel: "🧳", college: "🎒", gaming: "🎮", home: "🏠",
  wedding: "💍", festival: "🎉", baby: "🍼", grocery: "🛒",
};
const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Rebuild a minimal Product per bundle item so one UCP checkout session can carry the whole set. */
function itemsToProducts(items: BundleItem[]): Product[] {
  return items.map((it) => ({
    id: it.id,
    name: it.title,
    category: it.category,
    price: it.price,
    mrp: it.price,
    occasion_tags: [],
    description: it.title,
    image_url: it.image_url ?? "",
    stock: 5,
    delivery_days: 4,
    rating: it.rating ?? 0,
    review_count: 0,
    cod: false,
    ships_from: it.merchant ?? "India",
    variants: [],
    source: "websearch",
    merchant: it.merchant,
    productUrl: it.url,
  }));
}

export function BundleBuilder() {
  const checkout = useGuidedCheckout();
  const [templates, setTemplates] = useState<Record<string, string[]>>({});
  const [grocery, setGrocery] = useState<Bundle | null>(null);
  const [groceryLoading, setGroceryLoading] = useState(true);

  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [bundleCats, setBundleCats] = useState<string[] | null>(null); // categories behind the shown bundle (for "Save as")
  const [bundleBudget, setBundleBudget] = useState<number | undefined>(undefined); // cap used for the shown bundle
  const [openSavedId, setOpenSavedId] = useState<string | null>(null); // which saved bundle is expanded inline
  // Saved-bundle ids currently being built without their stored budget cap —
  // a per-run override, not a change to the saved bundle itself.
  const [noBudgetIds, setNoBudgetIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null); // which action is running
  const [error, setError] = useState<string | null>(null);

  const [customCats, setCustomCats] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [budget, setBudget] = useState("");

  const [saved, setSaved] = useState<
    { id: string; name: string; categories: string[]; maxBudget?: number }[]
  >([]);
  const [saveName, setSaveName] = useState("");

  const [groceryExtras, setGroceryExtras] = useState<string[]>([]);
  const [editingGrocery, setEditingGrocery] = useState(false);
  const [extraDraft, setExtraDraft] = useState("");

  const budgetNum = useMemo(() => {
    const n = parseFloat(budget);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }, [budget]);

  useEffect(() => {
    fetch("/api/bundles")
      .then((r) => { if (!r.ok) throw new Error("Could not load bundle templates."); return r.json(); })
      .then((d) => setTemplates(d.templates || {}))
      .catch(() => setError("Could not load bundle templates. Refresh the page to try again."));
  }, []);

  const loadGrocery = useCallback(async () => {
    setGroceryLoading(true);
    try {
      const res = await fetch("/api/bundles/grocery");
      if (res.ok) {
        const data = await res.json();
        setGrocery(data);
        setGroceryExtras(Array.isArray(data.extras) ? data.extras : []);
      } else {
        setGrocery(null);
      }
    } catch {
      setGrocery(null);
    } finally {
      setGroceryLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadGrocery();
  }, [loadGrocery]);

  const saveGroceryExtras = useCallback(
    async (next: string[]) => {
      const previous = groceryExtras;
      setGroceryExtras(next);
      setError(null);
      try {
        const response = await fetch("/api/bundles/grocery", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ extras: next }),
        });
        if (!response.ok) throw new Error("Could not save grocery extras.");
        void loadGrocery();
      } catch {
        setGroceryExtras(previous);
        setError("Could not save grocery extras. Please try again.");
      }
    },
    [loadGrocery, groceryExtras]
  );

  const loadSaved = useCallback(async () => {
    try {
      const res = await fetch("/api/bundles/saved");
      if (!res.ok) throw new Error("Could not load saved bundles.");
      setSaved((await res.json()).saved ?? []);
    } catch {
      setError("Could not load saved bundles. Refresh to try again.");
    }
  }, []);
  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const build = useCallback(
    async (
      payload: { type?: string; categories?: string[] },
      tag: string,
      maxBudget?: number
    ) => {
      setBusy(tag);
      setError(null);
      setBundle(null);
      setSaveName("");
      if (!tag.startsWith("saved-")) setOpenSavedId(null);
      // Remember the categories behind whatever we're showing, so any bundle
      // (template or custom) can be saved under a name.
      setBundleCats(payload.categories ?? (payload.type ? templates[payload.type] ?? [] : null));
      setBundleBudget(maxBudget);
      try {
        const res = await fetch("/api/bundles/build", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, maxBudget }),
        });
        const data = await res.json();
        if (!res.ok && res.status !== 422) throw new Error(data.error || "Build failed.");
        setBundle(data as Bundle);
      } catch (e) {
        setError((e as Error).message || "Build failed.");
      } finally {
        setBusy(null);
      }
    },
    [templates]
  );

  const saveCurrent = useCallback(async () => {
    if (!bundleCats || bundleCats.length === 0 || !saveName.trim()) return;
    setBusy("save");
    try {
      const res = await fetch("/api/bundles/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: saveName.trim(), categories: bundleCats, maxBudget: bundleBudget }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save.");
      setSaved(data.saved ?? []);
      setSaveName("");
    } catch (e) {
      setError((e as Error).message || "Could not save.");
    } finally {
      setBusy(null);
    }
  }, [bundleCats, saveName, bundleBudget]);

  const removeSaved = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/bundles/saved?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Could not delete saved bundle.");
      setSaved((await res.json()).saved ?? []);
    } catch {
      setError("Could not delete saved bundle. Please try again.");
    }
  }, []);

  const addCat = () => {
    const v = draft.trim().toLowerCase();
    if (v && !customCats.includes(v) && customCats.length < 8) setCustomCats((c) => [...c, v]);
    setDraft("");
  };

  return (
    <div className="space-y-8">
      {/* budget bar */}
      <div className="border-b border-black/[0.06] pb-3">
        <BudgetTracker />
      </div>

      {/* your usual groceries */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Your usual groceries</h2>
            <p className="text-xs text-muted-foreground">
              A re-order basket built from what you&apos;ve bought before
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 rounded-xl"
              onClick={() => setEditingGrocery((v) => !v)}
            >
              <Pencil className="h-3.5 w-3.5" />
              {editingGrocery ? "Done" : "Edit"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 rounded-xl"
              onClick={loadGrocery}
              disabled={groceryLoading}
            >
              {groceryLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Rebuild
            </Button>
          </div>
        </div>

        {editingGrocery ? (
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3">
            <p className="mb-2 text-xs text-muted-foreground">
              Add items you always want in this basket — they lead, then your past orders fill the rest.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {groceryExtras.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] bg-white px-2.5 py-1 text-xs"
                >
                  {c}
                  <button
                    type="button"
                    onClick={() => saveGroceryExtras(groceryExtras.filter((x) => x !== c))}
                  >
                    <X className="h-3 w-3 text-muted-foreground hover:text-foreground" />
                  </button>
                </span>
              ))}
              <input
                value={extraDraft}
                onChange={(e) => setExtraDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const v = extraDraft.trim().toLowerCase();
                    if (v && !groceryExtras.includes(v) && groceryExtras.length < 8) {
                      saveGroceryExtras([...groceryExtras, v]);
                    }
                    setExtraDraft("");
                  }
                }}
                placeholder="e.g. bread, eggs, coffee — Enter to add"
                className="min-w-[180px] flex-1 rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-sm outline-none"
              />
            </div>
          </div>
        ) : null}

        {groceryLoading ? (
          <div className="h-24 animate-pulse rounded-2xl bg-black/[0.04]" />
        ) : grocery ? (
          <BundleView
            bundle={grocery}
            onCheckout={() => checkout.startBundle(itemsToProducts(grocery.items))}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Couldn&apos;t build a grocery bundle right now.</p>
        )}
      </section>

      {/* saved custom bundles — sit alongside the grocery list; open inline */}
      {saved.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold tracking-tight">Your saved bundles</h2>
          <div className="space-y-2">
            {saved.map((b) => {
              const open = openSavedId === b.id;
              const building = busy === `saved-${b.id}`;
              const noBudget = noBudgetIds.has(b.id);
              const effectiveBudget = noBudget ? undefined : b.maxBudget;
              return (
                <div key={b.id} className="rounded-2xl border border-black/[0.08] bg-white">
                  <div className="flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{b.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {b.categories.join(" · ")}
                        {b.maxBudget ? (noBudget ? " · cap off" : ` · cap ${formatINR(b.maxBudget)}`) : ""}
                      </p>
                    </div>
                    {b.maxBudget ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={noBudget ? "secondary" : "outline"}
                        className="shrink-0 rounded-xl text-xs"
                        disabled={busy !== null}
                        title={noBudget ? "Re-apply this bundle's saved budget cap" : "Build this bundle ignoring its saved budget cap"}
                        onClick={() => {
                          const next = !noBudget;
                          setNoBudgetIds((prev) => {
                            const nextSet = new Set(prev);
                            if (next) nextSet.add(b.id);
                            else nextSet.delete(b.id);
                            return nextSet;
                          });
                          if (open) {
                            void build(
                              { categories: b.categories },
                              `saved-${b.id}`,
                              next ? undefined : b.maxBudget
                            );
                          }
                        }}
                      >
                        {noBudget ? "Cap off" : "No budget"}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="shrink-0 rounded-xl"
                      disabled={busy !== null && !open}
                      onClick={() => {
                        if (open) {
                          setOpenSavedId(null);
                          return;
                        }
                        setOpenSavedId(b.id);
                        void build({ categories: b.categories }, `saved-${b.id}`, effectiveBudget);
                      }}
                    >
                      {building ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : open ? (
                        "Close"
                      ) : (
                        "Open"
                      )}
                    </Button>
                    <button
                      type="button"
                      aria-label={`Remove ${b.name}`}
                      onClick={() => removeSaved(b.id)}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {open ? (
                    <div className="border-t border-black/[0.06] p-3">
                      {building ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">
                          Building &ldquo;{b.name}&rdquo;…
                        </p>
                      ) : bundle ? (
                        <BundleView
                          bundle={bundle}
                          onCheckout={() => checkout.startBundle(itemsToProducts(bundle.items))}
                        />
                      ) : error ? (
                        <p className="text-xs text-red-700">{error}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* templates */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Guided bundles</h2>
          <p className="text-xs text-muted-foreground">The full set every time — no budget cap</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Object.keys(templates).map((t) => (
            <button
              key={t}
              type="button"
              disabled={busy !== null}
              onClick={() => build({ type: t }, t)}
              className="flex flex-col items-start rounded-2xl border border-black/[0.08] bg-white p-4 text-left transition-shadow hover:shadow-sm disabled:opacity-50"
            >
              <span className="text-2xl">{TEMPLATE_ICON[t] || "📦"}</span>
              <span className="mt-2 text-sm font-semibold">{cap(t)}</span>
              <span className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                {(templates[t] || []).map(cap).join(" · ")}
              </span>
              {busy === t ? (
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" /> building…
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </section>

      {/* custom bundle */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Build a custom bundle</h2>
          <p className="text-xs text-muted-foreground">
            Add your own categories — we fill each one from live listings
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {customCats.map((c) => (
            <span
              key={c}
              className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] bg-white px-2.5 py-1 text-xs"
            >
              {c}
              <button type="button" onClick={() => setCustomCats((x) => x.filter((y) => y !== c))}>
                <X className="h-3 w-3 text-muted-foreground hover:text-foreground" />
              </button>
            </span>
          ))}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCat();
              }
            }}
            placeholder="e.g. protein bars, dish soap, phone case"
            className="min-w-[180px] flex-1 rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-sm outline-none"
          />
          <Button type="button" size="sm" variant="outline" className="gap-1 rounded-xl" onClick={addCat}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
            className="gap-1.5 rounded-xl"
            disabled={customCats.length === 0 || busy !== null}
            onClick={() => build({ categories: customCats }, "custom", budgetNum)}
          >
            {busy === "custom" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Build my bundle
          </Button>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Budget cap (optional)
            <span className="flex items-center rounded-lg border border-black/[0.1] bg-white px-2">
              <span>₹</span>
              <input
                type="number"
                inputMode="numeric"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. 3000"
                className="w-20 px-1 py-1.5 outline-none"
              />
            </span>
          </label>
        </div>
      </section>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      {bundle && !openSavedId ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold tracking-tight">{bundle.label}</h2>
          <BundleView bundle={bundle} onCheckout={() => checkout.startBundle(itemsToProducts(bundle.items))} />
          {bundleCats && bundleCats.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveCurrent()}
                placeholder="Name this bundle (e.g. Monthly staples)"
                className="min-w-[200px] flex-1 rounded-lg border border-black/[0.1] bg-white px-3 py-1.5 text-sm outline-none"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-xl"
                disabled={!saveName.trim() || busy !== null}
                onClick={saveCurrent}
              >
                {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save to my bundles"}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      <GuidedCheckoutDialog checkout={checkout} />
    </div>
  );
}

function BundleView({ bundle, onCheckout }: { bundle: Bundle; onCheckout?: () => void }) {
  const infeasible = bundle.status === "infeasible";
  const canBuy = bundle.items.length > 0;
  return (
    <div className="rounded-2xl border border-black/[0.08] bg-white">
      {bundle.note ? (
        <p className="border-b border-black/[0.05] px-4 py-2.5 text-xs text-muted-foreground">{bundle.note}</p>
      ) : null}

      {infeasible ? (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          Couldn&apos;t fill <span className="font-semibold">{bundle.categoryFailed}</span> within budget.
          {bundle.items.length > 0 ? " The items below fit." : ""}
        </div>
      ) : null}

      <ul className="divide-y divide-black/[0.05]">
        {bundle.items.map((it, i) => (
          <li key={i} className="flex items-center gap-3 p-3">
            {it.image_url ? (
              <img
                src={it.image_url}
                alt=""
                referrerPolicy="no-referrer"
                className="h-12 w-12 shrink-0 rounded-xl border border-black/[0.06] object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                📦
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{it.category}</p>
              <p className="truncate text-sm font-medium">{it.title}</p>
              <p className="truncate text-[11px] text-muted-foreground">
                {it.merchant}
                {it.eta ? ` · ${it.eta}` : ""}
                {it.rating ? ` · ${it.rating.toFixed(1)}★` : ""}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-sm font-semibold">{formatINR(it.landed)}</p>
              {it.landed !== it.price ? (
                <p className="text-[10px] text-muted-foreground">{formatINR(it.price)} + tax/ship</p>
              ) : null}
              {it.url ? (
                <a
                  href={it.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 inline-block text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  Visit {it.merchant || "site"}
                </a>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] px-4 py-3">
        <div>
          <span className="text-xs text-muted-foreground">
            {bundle.items.length} item{bundle.items.length === 1 ? "" : "s"} · all-in
          </span>
          <span className="ml-2 text-base font-semibold">{formatINR(bundle.total)}</span>
        </div>
        {canBuy && onCheckout ? (
          <Button type="button" size="sm" className="gap-1.5 rounded-xl" onClick={onCheckout}>
            <ShoppingBag className="h-3.5 w-3.5" />
            {infeasible ? "Check out these items" : "Check out bundle"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
