/**
 * BundleGrid — home-page bundle cards + emergency builder.
 *
 * Backend (shopping-assistant/main.py):
 *   GET  {apiBase}/bundles/templates        -> { bundle_types: [], templates: {} }
 *   POST {apiBase}/bundles/build            -> Bundle   { bundle_type, budget? }
 *   POST {apiBase}/bundles/build-emergency  -> Bundle   { need, budget? }
 *
 * Styling: Tailwind core utilities only (no arbitrary values / no @apply).
 * Never renders invented items — an "infeasible" bundle shows which category
 * failed and offers a budget bump + retry.
 */

import { useCallback, useEffect, useMemo, useState } from "react";

const ICONS = {
  outfit: "👕",
  travel: "🧳",
  college: "🎒",
  gaming: "🎮",
  home: "🏠",
  wedding: "💍",
  festival: "🎉",
  baby: "🍼",
  grocery: "🛒",
};

const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const title = (s) => (s || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function BundleGrid({ apiBase = "" }) {
  const [types, setTypes] = useState([]);
  const [templates, setTemplates] = useState({});
  const [loadingTypes, setLoadingTypes] = useState(true);
  const [typesError, setTypesError] = useState(null);

  const [budget, setBudget] = useState(""); // rupees, optional
  const [view, setView] = useState("grid"); // "grid" | "result"
  const [busy, setBusy] = useState(false);
  const [bundle, setBundle] = useState(null);
  const [buildError, setBuildError] = useState(null);
  const [lastRequest, setLastRequest] = useState(null); // { kind, payload }

  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [need, setNeed] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${apiBase}/bundles/templates`);
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const data = await res.json();
        if (!alive) return;
        setTypes(data.bundle_types || []);
        setTemplates(data.templates || {});
      } catch (e) {
        if (alive) setTypesError(e.message || "Could not load bundles.");
      } finally {
        if (alive) setLoadingTypes(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [apiBase]);

  const budgetBody = useMemo(() => {
    const n = parseFloat(budget);
    return Number.isFinite(n) && n > 0
      ? { hard_limit: n, mode: "best_value", scope: "basket", currency: "INR" }
      : null;
  }, [budget]);

  const runBuild = useCallback(
    async (kind, payload) => {
      setBusy(true);
      setBuildError(null);
      setBundle(null);
      setView("result");
      setLastRequest({ kind, payload });
      try {
        const path = kind === "emergency" ? "/bundles/build-emergency" : "/bundles/build";
        const res = await fetch(`${apiBase}${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || `Build failed (${res.status})`);
        setBundle(data);
      } catch (e) {
        setBuildError(e.message || "Build failed.");
      } finally {
        setBusy(false);
      }
    },
    [apiBase]
  );

  const buildBundle = (bundle_type) =>
    runBuild("standard", { bundle_type, budget: budgetBody });

  const buildEmergency = () => {
    const n = need.trim();
    if (!n) return;
    runBuild("emergency", { need: n, budget: budgetBody });
  };

  const retryWithMoreBudget = () => {
    if (!lastRequest) return;
    const current = parseFloat(budget) || bundle?.total || 0;
    const bumped = Math.max(Math.round(current * 1.25), Math.round((bundle?.total || 0) + 1000));
    setBudget(String(bumped));
    const nextBudget = { hard_limit: bumped, mode: "best_value", scope: "basket", currency: "INR" };
    runBuild(lastRequest.kind, { ...lastRequest.payload, budget: nextBudget });
  };

  // ---- results view ----
  if (view === "result") {
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-6">
        <button
          onClick={() => setView("grid")}
          className="mb-4 text-sm text-gray-500 hover:text-gray-900"
        >
          ← All bundles
        </button>

        {busy ? (
          <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
            Building your bundle…
          </div>
        ) : buildError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {buildError}
            <div>
              <button
                onClick={() => lastRequest && runBuild(lastRequest.kind, lastRequest.payload)}
                className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          </div>
        ) : bundle ? (
          <BundleResult
            bundle={bundle}
            onAdjustBudget={retryWithMoreBudget}
            budgetValue={budget}
            onBudgetChange={setBudget}
          />
        ) : null}
      </div>
    );
  }

  // ---- grid view ----
  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Build a bundle</h2>
          <p className="text-sm text-gray-500">
            One request, the whole set — we fill each category from live listings.
          </p>
        </div>
        <label className="text-xs text-gray-500">
          Budget (optional)
          <div className="mt-1 flex items-center rounded-lg border border-gray-300 bg-white px-2">
            <span className="text-sm text-gray-400">₹</span>
            <input
              type="number"
              inputMode="numeric"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="8000"
              className="w-24 px-1 py-1.5 text-sm outline-none"
            />
          </div>
        </label>
      </div>

      <button
        onClick={() => setEmergencyOpen((v) => !v)}
        className="mt-4 flex w-full items-center justify-between rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-left hover:bg-amber-100"
      >
        <span className="text-sm font-semibold text-amber-900">Need something urgently?</span>
        <span className="text-lg">⚡</span>
      </button>
      {emergencyOpen ? (
        <div className="mt-2 rounded-xl border border-amber-200 bg-white p-3">
          <p className="text-xs text-gray-500">
            We&apos;ll skip the value ranking and pick the fastest in-stock option per category.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              value={need}
              onChange={(e) => setNeed(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && buildEmergency()}
              placeholder="e.g. travel, umbrella, phone charger"
              className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-amber-400"
            />
            <button
              onClick={buildEmergency}
              disabled={!need.trim()}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-40"
            >
              Build now
            </button>
          </div>
        </div>
      ) : null}

      {loadingTypes ? (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-xl bg-gray-100" />
          ))}
        </div>
      ) : typesError ? (
        <p className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {typesError}
        </p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {types.map((t) => (
            <div
              key={t}
              className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 transition-shadow hover:shadow-sm"
            >
              <div className="text-2xl">{ICONS[t] || "📦"}</div>
              <h3 className="mt-2 text-sm font-semibold text-gray-900">{title(t)}</h3>
              <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">
                {(templates[t] || []).map(title).join(" · ")}
              </p>
              <button
                onClick={() => buildBundle(t)}
                className="mt-3 rounded-lg bg-gray-900 px-3 py-2 text-xs font-medium text-white hover:bg-gray-800"
              >
                Build my {title(t)} bundle
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BundleResult({ bundle, onAdjustBudget, budgetValue, onBudgetChange }) {
  const infeasible = bundle.status === "infeasible";
  const entries = Object.entries(bundle.items || {});
  const ds = bundle.delivery_summary;

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold text-gray-900">
          {title(bundle.type.replace(/^emergency:/, ""))} bundle
          {bundle.type.startsWith("emergency:") ? (
            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
              urgent
            </span>
          ) : null}
        </h2>
        <span className="text-sm font-semibold text-gray-900">{inr(bundle.total)}</span>
      </div>

      {infeasible ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-medium text-amber-900">
            Couldn&apos;t fill <span className="font-semibold">{title(bundle.category_failed)}</span>{" "}
            within budget.
          </p>
          <p className="mt-1 text-xs text-amber-800">
            The categories below fit; {title(bundle.category_failed)} had nothing in range.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-amber-300 bg-white px-2">
              <span className="text-sm text-gray-400">₹</span>
              <input
                type="number"
                value={budgetValue}
                onChange={(e) => onBudgetChange(e.target.value)}
                className="w-24 px-1 py-1.5 text-sm outline-none"
              />
            </div>
            <button
              onClick={onAdjustBudget}
              className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700"
            >
              Raise budget & retry
            </button>
          </div>
        </div>
      ) : null}

      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {entries.map(([category, product]) => (
          <li key={category} className="flex items-center gap-3 p-3">
            {product.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.image_url}
                alt={product.title}
                className="h-12 w-12 rounded-lg border border-gray-100 object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
                📦
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-wide text-gray-400">{title(category)}</p>
              <p className="truncate text-sm font-medium text-gray-900">{product.title}</p>
              <p className="truncate text-xs text-gray-500">
                {product.seller}
                {product.delivery_eta ? ` · ${product.delivery_eta}` : ""}
              </p>
            </div>
            <span className="shrink-0 text-sm font-medium text-gray-900">{inr(product.price)}</span>
          </li>
        ))}
      </ul>

      {ds ? (
        <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
          <p className="font-medium text-gray-900">Delivery</p>
          <p className="mt-1 text-gray-600">
            {ds.merchant_count} merchant{ds.merchant_count === 1 ? "" : "s"}
            {ds.bundle_eta ? ` · everything within ~${ds.bundle_eta}` : ""}
            {ds.slowest ? ` (${title(ds.slowest.category)} is slowest)` : ""}
          </p>
          {ds.consolidation_hint ? (
            <p className="mt-1 text-xs text-gray-500">{ds.consolidation_hint}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
