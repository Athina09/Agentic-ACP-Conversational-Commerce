/**
 * SpendDashboard — budget-vs-actual + spend breakdowns for one user.
 *
 * Backend: GET {apiBase}/spend-dashboard?user_id=...&period=week|month|all
 * (one call; see shopping-assistant/spend_analytics.py::spend_dashboard).
 *
 * Deps: react, recharts. Install where this is mounted:  npm i recharts
 * Styling: Tailwind core utilities only (no arbitrary values / no @apply).
 * Every number comes from the API; nothing is faked. Zero-data users get an
 * explicit "no spend recorded yet" state, never placeholder charts.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const PERIODS = [
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "all", label: "All Time" },
];

// A calm, non-neon categorical set. Charts only — not Tailwind classes.
const SERIES = ["#4f7cac", "#c97b63", "#6a9a7b", "#b0894f", "#8a7f9c", "#a86f83", "#5f7f8a", "#9c8a5a"];

const inr = (n) =>
  "₹" +
  Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

const toPairs = (obj) =>
  Object.entries(obj || {}).map(([name, value]) => ({ name, value: Number(value) || 0 }));

export default function SpendDashboard({ userId, apiBase = "" }) {
  const [period, setPeriod] = useState("month");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(
    async (signal) => {
      setLoading(true);
      setError(null);
      try {
        const url = `${apiBase}/spend-dashboard?user_id=${encodeURIComponent(
          userId
        )}&period=${period}`;
        const res = await fetch(url, { signal });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        setData(await res.json());
      } catch (e) {
        if (e.name !== "AbortError") setError(e.message || "Could not load spend data.");
      } finally {
        setLoading(false);
      }
    },
    [apiBase, userId, period]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  const categories = useMemo(() => toPairs(data?.by_category), [data]);
  const merchants = useMemo(
    () => toPairs(data?.by_merchant).slice(0, 6),
    [data]
  );
  const trend = useMemo(
    () => (data?.trend || []).map((r) => ({ date: r.date?.slice(5), total: Number(r.total) || 0 })),
    [data]
  );
  const recent = data?.recent_transactions || [];
  const balance = data?.balance_comparison || { has_budget: false };
  const hasAnySpend = (data?.total_spent || 0) > 0 || recent.length > 0;

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-5xl p-6">
        <div className="h-8 w-48 animate-pulse rounded bg-gray-200" />
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="h-64 animate-pulse rounded-xl bg-gray-100" />
          <div className="h-64 animate-pulse rounded-xl bg-gray-100" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-5xl p-6">
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
        <button
          onClick={() => load()}
          className="mt-3 rounded-lg border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      {/* header + period filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-gray-500">
            Total spent · {PERIODS.find((p) => p.key === period)?.label}
          </p>
          <p className="mt-1 text-3xl font-semibold text-gray-900">
            {inr(data?.total_spent)}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-gray-200 p-0.5">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              onClick={() => setPeriod(p.key)}
              className={
                "rounded-md px-3 py-1.5 text-sm transition-colors " +
                (period === p.key
                  ? "bg-gray-900 text-white"
                  : "text-gray-600 hover:bg-gray-100")
              }
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!hasAnySpend ? (
        <div className="mt-10 rounded-xl border border-dashed border-gray-300 px-6 py-14 text-center">
          <p className="text-base font-medium text-gray-800">No spend recorded yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">
            Once a payment is captured it will show up here — broken down by category, merchant and
            day, and compared against your budget.
          </p>
        </div>
      ) : (
        <>
          {/* budget vs actual */}
          <section className="mt-6 rounded-xl border border-gray-200 p-4">
            <h2 className="text-sm font-semibold text-gray-900">Budget vs actual</h2>
            <BalanceComparison balance={balance} />
          </section>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* category breakdown */}
            <ChartCard title="By category">
              {categories.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie
                      data={categories}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={90}
                    >
                      {categories.map((_, i) => (
                        <Cell key={i} fill={SERIES[i % SERIES.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => inr(v)} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <Empty>No categorised spend in this period.</Empty>
              )}
              <Legend items={categories} />
            </ChartCard>

            {/* trend */}
            <ChartCard title="Daily trend">
              {trend.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={trend} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={16} />
                    <YAxis tick={{ fontSize: 11 }} width={48} />
                    <Tooltip formatter={(v) => inr(v)} />
                    <Line
                      type="monotone"
                      dataKey="total"
                      stroke="#4f7cac"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <Empty>Not enough data for a trend yet.</Empty>
              )}
            </ChartCard>

            {/* top merchants */}
            <ChartCard title="Top merchants">
              {merchants.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart
                    data={merchants}
                    layout="vertical"
                    margin={{ top: 4, right: 12, bottom: 0, left: 8 }}
                  >
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      tick={{ fontSize: 11 }}
                      width={96}
                    />
                    <Tooltip formatter={(v) => inr(v)} />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                      {merchants.map((_, i) => (
                        <Cell key={i} fill={SERIES[i % SERIES.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty>No merchant spend in this period.</Empty>
              )}
            </ChartCard>

            {/* recent transactions */}
            <ChartCard title="Recent transactions">
              {recent.length ? (
                <ul className="max-h-60 divide-y divide-gray-100 overflow-y-auto">
                  {recent.map((t) => (
                    <li key={t.id} className="flex items-center justify-between py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-gray-900">{t.merchant}</p>
                        <p className="truncate text-xs text-gray-500">
                          {t.category} · {formatDate(t.timestamp)}
                        </p>
                      </div>
                      <span className="ml-3 shrink-0 text-sm font-medium text-gray-900">
                        {inr(t.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No transactions yet.</Empty>
              )}
            </ChartCard>
          </div>
        </>
      )}
    </div>
  );
}

function BalanceComparison({ balance }) {
  if (!balance || balance.has_budget === false) {
    return (
      <div className="mt-3 rounded-lg bg-gray-50 px-4 py-4 text-center">
        <p className="text-sm text-gray-700">No budget set for this user.</p>
        <p className="mt-0.5 text-xs text-gray-500">
          Set a budget to see how spending tracks against your limit.
        </p>
      </div>
    );
  }

  const pct = Math.max(0, Number(balance.percent_used) || 0);
  const clamped = Math.min(pct, 100);
  const barColor = balance.over_budget
    ? "bg-red-500"
    : pct >= 80
    ? "bg-yellow-500"
    : "bg-green-500";

  const donut = [
    { name: "Spent", value: Math.max(0, Number(balance.spent) || 0) },
    { name: "Remaining", value: Math.max(0, Number(balance.remaining) || 0) },
  ];
  const donutColors = [balance.over_budget ? "#ef4444" : "#4f7cac", "#e5e7eb"];

  return (
    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_200px] sm:items-center">
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-gray-700">
            {inr(balance.spent)} <span className="text-gray-400">of</span> {inr(balance.limit)}
          </span>
          <span
            className={
              "font-medium " + (balance.over_budget ? "text-red-600" : "text-gray-600")
            }
          >
            {pct.toFixed(0)}%
          </span>
        </div>
        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
          <div
            className={"h-full rounded-full " + barColor}
            style={{ width: clamped + "%" }}
          />
        </div>
        <p className="mt-2 text-xs">
          {balance.over_budget ? (
            <span className="text-red-600">
              Over budget by {inr(balance.over_by)}.
            </span>
          ) : (
            <span className="text-gray-500">{inr(balance.remaining)} remaining.</span>
          )}
        </p>
      </div>

      <div className="mx-auto">
        <ResponsiveContainer width={180} height={160}>
          <PieChart>
            <Pie
              data={donut}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={45}
              outerRadius={70}
              startAngle={90}
              endAngle={-270}
            >
              {donut.map((_, i) => (
                <Cell key={i} fill={donutColors[i]} />
              ))}
            </Pie>
            <Tooltip formatter={(v) => inr(v)} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ChartCard({ title, children }) {
  return (
    <section className="rounded-xl border border-gray-200 p-4">
      <h2 className="mb-2 text-sm font-semibold text-gray-900">{title}</h2>
      {children}
    </section>
  );
}

function Legend({ items }) {
  if (!items?.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {items.map((it, i) => (
        <li key={it.name} className="flex items-center gap-1.5 text-xs text-gray-600">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: SERIES[i % SERIES.length] }}
          />
          {it.name} · {inr(it.value)}
        </li>
      ))}
    </ul>
  );
}

function Empty({ children }) {
  return (
    <div className="flex h-40 items-center justify-center text-center text-sm text-gray-400">
      {children}
    </div>
  );
}

function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
