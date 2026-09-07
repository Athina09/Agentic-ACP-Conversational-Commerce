/**
 * HomePage — Guided Product Discovery.
 *
 *   [ What are you shopping for? ]            -> POST /search
 *   Or start with a guided bundle:  [cards]  -> guided questions -> POST /bundles/build-from-answers
 *   [ Need something urgently? ]             -> POST /bundles/build-emergency
 *
 * A bundle is only ever OFFERED. `POST /search` on a set-style query returns a
 * dismissible suggestion banner above the normal product results — it never
 * replaces what the user typed.
 *
 * Backend (shopping-assistant/main.py):
 *   POST /search, GET /bundles/templates, GET /bundles/guided-questions,
 *   POST /bundles/build-from-answers, POST /bundles/build-emergency
 *
 * Tailwind core utilities only (no arbitrary values / no @apply). Needs a
 * running API; pass its base URL as `apiBase`.
 */

import { useCallback, useEffect, useMemo, useState } from "react";

const ICONS = {
  outfit: "👕", travel: "🧳", college: "🎒", gaming: "🎮", home: "🏠",
  wedding: "💍", festival: "🎉", baby: "🍼", grocery: "🛒",
};
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const cap = (s) => (s || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function HomePage({ apiBase = "" }) {
  const api = (p) => `${apiBase}${p}`;

  const [types, setTypes] = useState([]);
  const [templates, setTemplates] = useState({});

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState(null); // {type, ...}
  const [searchError, setSearchError] = useState(null);
  const [dismissedSuggestion, setDismissedSuggestion] = useState(false);

  const [guided, setGuided] = useState(null); // { bundle_type, questions, answers, step }
  const [bundleBusy, setBundleBusy] = useState(false);
  const [bundle, setBundle] = useState(null);
  const [bundleError, setBundleError] = useState(null);

  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [need, setNeed] = useState("");

  const [swapFor, setSwapFor] = useState(null); // { category, results, loading }

  useEffect(() => {
    let alive = true;
    fetch(api("/bundles/templates"))
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setTypes(d.bundle_types || []);
        setTemplates(d.templates || {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- search ----
  const runSearch = useCallback(
    async (q) => {
      const text = (q ?? query).trim();
      if (!text) return;
      setSearching(true);
      setSearchError(null);
      setDismissedSuggestion(false);
      setBundle(null);
      try {
        const res = await fetch(api("/search"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: text }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Search failed.");
        setSearchResult(data);
      } catch (e) {
        setSearchError(e.message || "Search failed.");
      } finally {
        setSearching(false);
      }
    },
    [query, apiBase] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ---- guided bundle flow ----
  const openGuided = useCallback(
    async (bundleType) => {
      setBundle(null);
      setBundleError(null);
      try {
        const res = await fetch(api(`/bundles/guided-questions?bundle_type=${encodeURIComponent(bundleType)}`));
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Could not load questions.");
        setGuided({ bundle_type: bundleType, questions: data.questions || [], answers: {}, step: 0 });
      } catch (e) {
        setBundleError(e.message);
      }
    },
    [apiBase] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const submitGuided = useCallback(async () => {
    if (!guided) return;
    setBundleBusy(true);
    setBundleError(null);
    try {
      const res = await fetch(api("/bundles/build-from-answers"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bundle_type: guided.bundle_type, answers: guided.answers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Build failed.");
      setBundle(data);
      setGuided(null);
    } catch (e) {
      setBundleError(e.message);
    } finally {
      setBundleBusy(false);
    }
  }, [guided, apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildEmergency = useCallback(async () => {
    const n = need.trim();
    if (!n) return;
    setBundleBusy(true);
    setBundleError(null);
    setBundle(null);
    try {
      const res = await fetch(api("/bundles/build-emergency"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ need: n }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Build failed.");
      setBundle(data);
      setEmergencyOpen(false);
    } catch (e) {
      setBundleError(e.message);
    } finally {
      setBundleBusy(false);
    }
  }, [need, apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- swap one item ----
  const startSwap = useCallback(
    async (category) => {
      setSwapFor({ category, results: [], loading: true });
      try {
        const res = await fetch(api("/search"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: category.replace(/_/g, " ") }),
        });
        const data = await res.json();
        const results = data.type === "product_list" ? data.results : data.preview?.items ? [] : [];
        setSwapFor({ category, results: results || [], loading: false });
      } catch {
        setSwapFor({ category, results: [], loading: false });
      }
    },
    [apiBase] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const applySwap = (product) => {
    setBundle((b) => {
      if (!b) return b;
      const items = { ...b.items, [swapFor.category]: product };
      const total = Object.values(items).reduce((s, p) => s + (p.price || 0), 0);
      return { ...b, items, total };
    });
    setSwapFor(null);
  };

  const suggestion =
    searchResult?.type === "bundle_suggestion" && !dismissedSuggestion ? searchResult : null;
  const productList =
    searchResult?.type === "product_list"
      ? searchResult.results
      : suggestion
        ? [] // suggestion shown; the plain list is a click away via "Just search"
        : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      {/* search */}
      <h1 className="text-center text-2xl font-semibold text-gray-900">What are you shopping for?</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch();
        }}
        className="mx-auto mt-4 flex max-w-xl items-center gap-2 rounded-full border border-gray-300 bg-white px-2 py-1.5 shadow-sm focus-within:border-gray-400"
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. running shoes, wedding shopping, going on a trip"
          className="flex-1 bg-transparent px-3 py-1.5 text-sm outline-none"
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="rounded-full bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
        >
          {searching ? "…" : "Search"}
        </button>
      </form>

      {searchError ? (
        <p className="mx-auto mt-3 max-w-xl rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {searchError}
        </p>
      ) : null}

      {/* bundle suggestion banner — never auto-navigates */}
      {suggestion ? (
        <div className="mx-auto mt-4 max-w-xl rounded-xl border-2 border-gray-900 bg-gray-50 p-4">
          <p className="text-sm text-gray-800">{suggestion.message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => setBundle(suggestion.preview)}
              className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
            >
              See full {cap(suggestion.bundle_type)} bundle
            </button>
            <button
              onClick={() => setDismissedSuggestion(true)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
            >
              Just search “{suggestion.original_query}”
            </button>
          </div>
        </div>
      ) : null}

      {/* plain product results */}
      {productList && productList.length > 0 ? (
        <ul className="mx-auto mt-4 max-w-xl divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
          {productList.map((p) => (
            <ProductRow key={p.id} product={p} />
          ))}
        </ul>
      ) : productList && productList.length === 0 && !suggestion ? (
        <p className="mx-auto mt-4 max-w-xl text-center text-sm text-gray-500">
          Nothing found for “{searchResult.original_query}”.
        </p>
      ) : null}

      {/* guided bundle grid */}
      {!bundle ? (
        <div className="mt-10">
          <p className="text-sm font-medium text-gray-700">Or start with a guided bundle</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {types.map((t) => (
              <button
                key={t}
                onClick={() => openGuided(t)}
                className="flex flex-col items-start rounded-xl border border-gray-200 bg-white p-4 text-left transition-shadow hover:shadow-sm"
              >
                <span className="text-2xl">{ICONS[t] || "📦"}</span>
                <span className="mt-2 text-sm font-semibold text-gray-900">{cap(t)}</span>
                <span className="mt-0.5 line-clamp-2 text-xs text-gray-500">
                  {(templates[t] || []).map(cap).join(" · ")}
                </span>
              </button>
            ))}
          </div>

          <button
            onClick={() => setEmergencyOpen((v) => !v)}
            className="mt-4 flex w-full items-center justify-between rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3 hover:bg-amber-100"
          >
            <span className="text-sm font-semibold text-amber-900">Need something urgently?</span>
            <span className="text-lg">⚡</span>
          </button>
          {emergencyOpen ? (
            <div className="mt-2 flex gap-2 rounded-xl border border-amber-200 bg-white p-3">
              <input
                value={need}
                onChange={(e) => setNeed(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && buildEmergency()}
                placeholder="e.g. travel, umbrella, phone charger"
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-amber-400"
              />
              <button
                onClick={buildEmergency}
                disabled={!need.trim() || bundleBusy}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-40"
              >
                Build now
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {bundleError ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {bundleError}
        </p>
      ) : null}

      {/* guided question form */}
      {guided ? (
        <GuidedForm
          guided={guided}
          setGuided={setGuided}
          onSubmit={submitGuided}
          busy={bundleBusy}
        />
      ) : null}

      {/* bundle result */}
      {bundle ? (
        <BundleResult
          bundle={bundle}
          onBack={() => setBundle(null)}
          onSwap={startSwap}
          swapFor={swapFor}
          onApplySwap={applySwap}
          onCancelSwap={() => setSwapFor(null)}
        />
      ) : null}
    </div>
  );
}

function GuidedForm({ guided, setGuided, onSubmit, busy }) {
  const { questions, answers, step } = guided;
  const q = questions[step];
  const last = step >= questions.length - 1;
  const set = (val) => setGuided({ ...guided, answers: { ...answers, [q.key]: val } });

  if (!q) return null;
  return (
    <div className="mx-auto mt-6 max-w-md rounded-2xl border border-gray-200 bg-white p-5">
      <p className="text-xs text-gray-400">
        {cap(guided.bundle_type)} bundle · question {step + 1} of {questions.length}
      </p>
      <label className="mt-2 block text-sm font-medium text-gray-900">{q.question}</label>
      <input
        autoFocus
        type={q.type === "number" ? "number" : "text"}
        inputMode={q.type === "number" ? "numeric" : "text"}
        value={answers[q.key] ?? ""}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (last ? onSubmit() : setGuided({ ...guided, step: step + 1 }))}
        className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-400"
        placeholder={q.type === "number" ? "e.g. 8000" : "type or leave blank"}
      />
      <div className="mt-4 flex items-center justify-between">
        <button
          onClick={() => (step === 0 ? setGuided(null) : setGuided({ ...guided, step: step - 1 }))}
          className="text-sm text-gray-500 hover:text-gray-900"
        >
          {step === 0 ? "Cancel" : "← Back"}
        </button>
        <button
          onClick={() => (last ? onSubmit() : setGuided({ ...guided, step: step + 1 }))}
          disabled={busy}
          className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
        >
          {busy ? "Building…" : last ? "Build bundle" : "Next"}
        </button>
      </div>
    </div>
  );
}

function BundleResult({ bundle, onBack, onSwap, swapFor, onApplySwap, onCancelSwap }) {
  const infeasible = bundle.status === "infeasible";
  const entries = Object.entries(bundle.items || {});
  const ds = bundle.delivery_summary;

  return (
    <div className="mx-auto mt-6 max-w-xl">
      <button onClick={onBack} className="mb-3 text-sm text-gray-500 hover:text-gray-900">
        ← Back
      </button>
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold text-gray-900">
          {cap(String(bundle.type).replace(/^emergency:/, ""))} bundle
        </h2>
        <span className="text-sm font-semibold text-gray-900">{inr(bundle.total)}</span>
      </div>

      {infeasible ? (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Couldn&apos;t fill <span className="font-semibold">{cap(bundle.category_failed)}</span> within
          budget. The items below fit.
        </div>
      ) : null}

      <ul className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {entries.map(([category, product]) => (
          <li key={category} className="p-3">
            <div className="flex items-center gap-3">
              <Thumb src={product.image_url} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-wide text-gray-400">{cap(category)}</p>
                <p className="truncate text-sm font-medium text-gray-900">{product.title}</p>
                <p className="truncate text-xs text-gray-500">
                  {product.seller}
                  {product.delivery_eta ? ` · ${product.delivery_eta}` : ""}
                </p>
              </div>
              <span className="shrink-0 text-sm font-medium text-gray-900">{inr(product.price)}</span>
              <button
                onClick={() => onSwap(category)}
                className="shrink-0 rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
              >
                Swap
              </button>
            </div>

            {swapFor?.category === category ? (
              <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-2">
                {swapFor.loading ? (
                  <p className="text-xs text-gray-500">Finding alternatives…</p>
                ) : swapFor.results.length === 0 ? (
                  <p className="text-xs text-gray-500">No alternatives found.</p>
                ) : (
                  <ul className="max-h-48 divide-y divide-gray-100 overflow-y-auto">
                    {swapFor.results.slice(0, 8).map((alt) => (
                      <li key={alt.id} className="flex items-center justify-between py-1.5">
                        <span className="min-w-0 truncate text-xs text-gray-800">{alt.title}</span>
                        <span className="ml-2 flex shrink-0 items-center gap-2">
                          <span className="text-xs text-gray-500">{inr(alt.price)}</span>
                          <button
                            onClick={() => onApplySwap(alt)}
                            className="rounded bg-gray-900 px-2 py-0.5 text-[11px] text-white"
                          >
                            Use
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <button onClick={onCancelSwap} className="mt-1 text-[11px] text-gray-400 hover:text-gray-700">
                  Cancel
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      {ds ? (
        <p className="mt-3 text-xs text-gray-500">
          {ds.merchant_count} merchant{ds.merchant_count === 1 ? "" : "s"}
          {ds.bundle_eta ? ` · everything within ~${ds.bundle_eta}` : ""}
          {ds.consolidation_hint ? ` — ${ds.consolidation_hint}` : ""}
        </p>
      ) : null}
    </div>
  );
}

function ProductRow({ product }) {
  return (
    <li className="flex items-center gap-3 p-3">
      <Thumb src={product.image_url} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-gray-900">{product.title}</p>
        <p className="truncate text-xs text-gray-500">{product.seller}</p>
      </div>
      <span className="shrink-0 text-sm font-medium text-gray-900">{inr(product.price)}</span>
    </li>
  );
}

function Thumb({ src }) {
  const [ok, setOk] = useState(Boolean(src));
  return ok ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      onError={() => setOk(false)}
      className="h-10 w-10 shrink-0 rounded-lg border border-gray-100 object-cover"
    />
  ) : (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
      📦
    </div>
  );
}
