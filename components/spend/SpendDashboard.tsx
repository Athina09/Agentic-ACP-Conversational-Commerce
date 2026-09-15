"use client";

/**
 * SpendDashboard — budget-vs-actual + spend breakdowns, built from the shopper's
 * own completed checkouts (GET /api/spend-dashboard). Same visual language as the
 * Order Inbox: #f8f9fa ground, white rounded-2xl cards, subtle borders.
 * Every number comes from the API; a shopper with no orders gets an explicit
 * empty state, never placeholder charts.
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
import { Loader2, PieChart as PieIcon, Wallet } from "lucide-react";

type BalanceComparison =
  | { has_budget: false }
  | {
      has_budget: true;
      limit: number;
      spent: number;
      remaining: number;
      percent_used: number;
      over_budget: boolean;
      over_by: number;
    };

type TxnRow = {
  id: string;
  merchant: string;
  category: string;
  amount: number;
  timestamp: string;
};

type DashboardData = {
  period: string;
  total_spent: number;
  by_category: Record<string, number>;
  by_merchant: Record<string, number>;
  trend: { date: string; total: number }[];
  balance_comparison: BalanceComparison;
  recent_transactions: TxnRow[];
};

const PERIODS = [
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "all", label: "All Time" },
] as const;

// Restrained set that sits with the app's neutral palette.
const SERIES = ["#171717", "#6b7280", "#9ca3af", "#3f6212", "#9a3412", "#1e40af", "#7c2d12", "#4c1d95"];

const inr = (n: number) =>
  "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

const toPairs = (obj: Record<string, number> | undefined) =>
  Object.entries(obj || {}).map(([name, value]) => ({ name, value: Number(value) || 0 }));

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export default function SpendDashboard() {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("month");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/spend-dashboard?period=${period}`, { signal });
        if (!res.ok) throw new Error("Could not load spend data.");
        setData((await res.json()) as DashboardData);
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setError((e as Error).message || "Could not load spend data.");
        }
      } finally {
        setLoading(false);
      }
    },
    [period]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  // Re-pull (and re-draw the Budget-vs-actual chart) whenever the budget changes.
  useEffect(() => {
    const onChange = () => void load();
    window.addEventListener("spend-budget-changed", onChange);
    return () => window.removeEventListener("spend-budget-changed", onChange);
  }, [load]);

  const categories = useMemo(() => toPairs(data?.by_category), [data]);
  const merchants = useMemo(() => toPairs(data?.by_merchant).slice(0, 6), [data]);
  const trend = useMemo(
    () => (data?.trend || []).map((r) => ({ date: r.date?.slice(5), total: Number(r.total) || 0 })),
    [data]
  );
  const recent = data?.recent_transactions || [];
  const balance: BalanceComparison = data?.balance_comparison ?? { has_budget: false };
  const hasAnySpend = (data?.total_spent || 0) > 0 || recent.length > 0;

  if (loading && !data) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
        <p className="text-sm">Loading your spend…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
        {error}
        <div>
          <button
            onClick={() => load()}
            className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* total + period filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Total spent · {PERIODS.find((p) => p.key === period)?.label}
          </p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
            {inr(data?.total_spent ?? 0)}
          </p>
        </div>
        <div className="inline-flex rounded-full border border-black/[0.08] bg-white p-0.5">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              onClick={() => setPeriod(p.key)}
              className={
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors " +
                (period === p.key
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted")
              }
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!hasAnySpend ? (
        <div className="rounded-2xl border border-black/[0.08] bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Wallet className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-medium text-foreground">No spend recorded yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Each order you check out shows up here — broken down by category, merchant and day, and
            compared against any budget you set during checkout.
          </p>
        </div>
      ) : (
        <>
          {/* budget vs actual */}
          <Card title="Budget vs actual">
            <BalanceView balance={balance} />
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="By category" icon>
              {categories.length ? (
                <>
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie
                        data={categories}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={84}
                      >
                        {categories.map((_, i) => (
                          <Cell key={i} fill={SERIES[i % SERIES.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => inr(Number(value))} />
                    </PieChart>
                  </ResponsiveContainer>
                  <Legend items={categories} />
                </>
              ) : (
                <Empty>No categorised spend in this period.</Empty>
              )}
            </Card>

            <Card title="Daily trend">
              {trend.length ? (
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={trend} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef0f2" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={16} />
                    <YAxis tick={{ fontSize: 11 }} width={48} />
                    <Tooltip formatter={(value) => inr(Number(value))} />
                    <Line type="monotone" dataKey="total" stroke="#171717" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <Empty>Not enough data for a trend yet.</Empty>
              )}
            </Card>

            <Card title="Top merchants">
              {merchants.length ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart
                    data={merchants}
                    layout="vertical"
                    margin={{ top: 4, right: 12, bottom: 0, left: 8 }}
                  >
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={100} />
                    <Tooltip formatter={(value) => inr(Number(value))} />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]} fill="#171717" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty>No merchant spend in this period.</Empty>
              )}
            </Card>

            <Card title="Recent orders">
              {recent.length ? (
                <ul className="max-h-56 divide-y divide-black/[0.04] overflow-y-auto">
                  {recent.map((t) => (
                    <li key={t.id} className="flex items-center justify-between py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">{t.merchant}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {t.category} · {formatDate(t.timestamp)}
                        </p>
                      </div>
                      <span className="ml-3 shrink-0 text-sm font-medium text-foreground">
                        {inr(t.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No orders in this period.</Empty>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function BalanceView({ balance }: { balance: BalanceComparison }) {
  if (!balance.has_budget) {
    return (
      <div className="rounded-xl bg-[#f7f7f8] px-4 py-5 text-center">
        <p className="text-sm text-foreground">No budget set.</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          State a budget during checkout (&ldquo;keep it under ₹5,000&rdquo;) and it&apos;ll track here.
        </p>
      </div>
    );
  }

  const pct = Math.max(0, Number(balance.percent_used) || 0);
  const clamped = Math.min(pct, 100);
  const barColor = balance.over_budget
    ? "bg-red-500"
    : pct >= 80
      ? "bg-amber-500"
      : "bg-emerald-500";

  const donut = [
    { name: "Spent", value: Math.max(0, Number(balance.spent) || 0) },
    { name: "Remaining", value: Math.max(0, Number(balance.remaining) || 0) },
  ];
  const donutColors = [balance.over_budget ? "#ef4444" : "#171717", "#e5e7eb"];

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-[1fr_180px] sm:items-center">
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-muted-foreground">
            <span className="font-medium text-foreground">{inr(balance.spent)}</span> of{" "}
            {inr(balance.limit)}
          </span>
          <span
            className={"font-semibold " + (balance.over_budget ? "text-red-600" : "text-foreground")}
          >
            {pct.toFixed(0)}%
          </span>
        </div>
        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-muted">
          <div className={"h-full rounded-full " + barColor} style={{ width: clamped + "%" }} />
        </div>
        <p className="mt-2 text-xs">
          {balance.over_budget ? (
            <span className="font-medium text-red-600">Over budget by {inr(balance.over_by)}.</span>
          ) : (
            <span className="text-muted-foreground">{inr(balance.remaining)} remaining.</span>
          )}
        </p>
      </div>
      <div className="mx-auto">
        <ResponsiveContainer width={168} height={150}>
          <PieChart>
            <Pie
              data={donut}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={42}
              outerRadius={66}
              startAngle={90}
              endAngle={-270}
            >
              {donut.map((_, i) => (
                <Cell key={i} fill={donutColors[i]} />
              ))}
            </Pie>
            <Tooltip formatter={(value) => inr(Number(value))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Card({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-black/[0.08] bg-white p-5">
      <div className="mb-3 flex items-center gap-1.5">
        {icon ? <PieIcon className="h-3.5 w-3.5 text-muted-foreground" /> : null}
        <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Legend({ items }: { items: { name: string; value: number }[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {items.map((it, i) => (
        <li key={it.name} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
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

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-36 items-center justify-center text-center text-xs text-muted-foreground">
      {children}
    </div>
  );
}
