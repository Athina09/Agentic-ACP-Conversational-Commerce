/**
 * Spend Dashboard data — built from the shopper's own completed checkouts.
 *
 * Same source as the Order Inbox (`checkoutSessionStore`), filtered to real
 * `completed` sessions only. The `chk_demo_*` seed orders the inbox shows for
 * illustration are excluded here — this page reports actual spend or nothing.
 *
 * There is no account system in this app, so "the user" is whoever this browser
 * session's checkout store belongs to. No user_id, no external service.
 */

import { checkoutSessionStore } from "@/lib/infrastructure/ucp/session-store";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import { getSpendBudget, type SpendBudget } from "@/lib/spend/budget";
import type { StoredCheckout, UcpCheckoutSession } from "@/lib/domain/checkout/types";

export type SpendPeriod = "week" | "month" | "all";

export type SpendTransaction = {
  id: string;
  merchant: string;
  category: string;
  amount: number;
  timestamp: string;
};

export type BalanceComparison =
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

export type SpendDashboardData = {
  period: SpendPeriod;
  total_spent: number;
  by_category: Record<string, number>;
  by_merchant: Record<string, number>;
  trend: { date: string; total: number }[];
  balance_comparison: BalanceComparison;
  recent_transactions: SpendTransaction[];
};

const DAY_MS = 86_400_000;
const WINDOW: Record<string, number> = { week: 7 * DAY_MS, month: 30 * DAY_MS };

function isDemo(id: string): boolean {
  return id.startsWith("chk_demo");
}

/**
 * Order total in rupees. Checkout totals are always stored in minor units
 * (paise — see `rupeesToMinor` in checkout/line-items.ts), so this divides by
 * 100 unconditionally. Prefers the session `total`, then the sum of line-item
 * totals, then unit-price × qty as a last resort.
 */
function sessionTotalRupees(session: UcpCheckoutSession): number {
  const sessionTotal = session.totals.find((t) => t.type === "total")?.amount;
  let minor = typeof sessionTotal === "number" ? sessionTotal : 0;
  if (minor <= 0) {
    minor = session.line_items.reduce((s, li) => {
      const lineTotal = li.totals.find((t) => t.type === "total")?.amount;
      return s + (typeof lineTotal === "number" ? lineTotal : li.item.price * li.quantity);
    }, 0);
  }
  return Math.round(minor / 100);
}

function merchantFor(session: UcpCheckoutSession): string {
  const first = session.line_items[0];
  const cat = first ? getProductById(first.item.id) : null;
  return (
    cat?.merchant ||
    cat?.ships_from ||
    (session.id.includes("amazon")
      ? "Amazon"
      : session.id.includes("flipkart")
        ? "Flipkart"
        : "ACP Mart India")
  );
}

function categoryFor(session: UcpCheckoutSession): string {
  for (const li of session.line_items) {
    const c = getProductById(li.item.id)?.category;
    if (c) return c;
  }
  return "uncategorized";
}

function sortedDesc(map: Map<string, number>): Record<string, number> {
  return Object.fromEntries(
    [...map.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v * 100) / 100])
  );
}

export async function getSpendDashboard(period: SpendPeriod = "month"): Promise<SpendDashboardData> {
  const store = checkoutSessionStore();
  const all: StoredCheckout[] =
    typeof store.values === "function" ? (await store.values()).filter((s) => s?.session) : [];

  const completed = all.filter(
    (s) => s.session.status === "completed" && !isDemo(s.session.id)
  );

  const now = Date.now();
  const windowMs = WINDOW[period];
  const cutoff = windowMs ? now - windowMs : 0;

  type Row = { ts: number; amount: number; category: string; merchant: string; id: string };
  const rows: Row[] = completed
    .map((s) => ({
      id: s.session.id,
      ts: s.completedAt ?? now,
      amount: sessionTotalRupees(s.session),
      category: categoryFor(s.session),
      merchant: merchantFor(s.session),
    }))
    .filter((r) => r.amount > 0 && r.ts >= cutoff)
    .sort((a, b) => b.ts - a.ts);

  const byCategory = new Map<string, number>();
  const byMerchant = new Map<string, number>();
  const byDay = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    total += r.amount;
    byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.amount);
    byMerchant.set(r.merchant, (byMerchant.get(r.merchant) ?? 0) + r.amount);
    const day = new Date(r.ts).toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + r.amount);
  }

  // Trend: gap-filled across the window (week/month) so the line isn't misleading;
  // for "all", just the days that have spend.
  let trend: { date: string; total: number }[];
  if (windowMs) {
    trend = [];
    for (let d = new Date(cutoff); d.getTime() <= now; d = new Date(d.getTime() + DAY_MS)) {
      const key = d.toISOString().slice(0, 10);
      trend.push({ date: key, total: Math.round((byDay.get(key) ?? 0) * 100) / 100 });
    }
  } else {
    trend = [...byDay.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, t]) => ({ date, total: Math.round(t * 100) / 100 }));
  }

  // Prefer the shopper's own monthly / weekly cap for the shown period; fall
  // back to the max per-checkout budget_max only when no cap is set.
  const spendBudget = await getSpendBudget();
  const periodCap =
    period === "week" ? spendBudget.weekly : period === "month" ? spendBudget.monthly : undefined;
  const balance_comparison: BalanceComparison =
    periodCap && periodCap > 0
      ? {
          has_budget: true,
          limit: periodCap,
          spent: Math.round(total),
          remaining: Math.round(periodCap - total),
          percent_used: Math.round((total / periodCap) * 1000) / 10,
          over_budget: total > periodCap,
          over_by: total > periodCap ? Math.round(total - periodCap) : 0,
        }
      : balanceComparison(completed, total);

  return {
    period,
    total_spent: Math.round(total * 100) / 100,
    by_category: sortedDesc(byCategory),
    by_merchant: sortedDesc(byMerchant),
    trend,
    balance_comparison,
    recent_transactions: rows.slice(0, 20).map((r) => ({
      id: r.id,
      merchant: r.merchant,
      category: r.category,
      amount: r.amount,
      timestamp: new Date(r.ts).toISOString(),
    })),
  };
}

/**
 * Budget vs actual. The app has no persistent user budget, so the only real
 * limit available is the max `budget_max` constraint the shopper stated during a
 * completed checkout. If none was ever stated, we say so — no invented ceiling.
 */
/** Total completed-checkout spend within the last `windowMs` (all-time if 0). */
async function spentWithin(windowMs: number): Promise<number> {
  const store = checkoutSessionStore();
  const all: StoredCheckout[] =
    typeof store.values === "function" ? (await store.values()).filter((s) => s?.session) : [];
  const cutoff = windowMs ? Date.now() - windowMs : 0;
  return all
    .filter((s) => s.session.status === "completed" && !isDemo(s.session.id))
    .filter((s) => (s.completedAt ?? Date.now()) >= cutoff)
    .reduce((sum, s) => sum + sessionTotalRupees(s.session), 0);
}

export type WindowBudgetStatus = {
  limit: number | null;
  spent: number;
  remaining: number | null;
  percent_used: number | null;
  over_budget: boolean;
  over_by: number;
};

export type SpendBudgetStatus = {
  budget: SpendBudget;
  monthly: WindowBudgetStatus;
  weekly: WindowBudgetStatus;
};

function windowStatus(limit: number | undefined, spent: number): WindowBudgetStatus {
  const s = Math.round(spent);
  if (!limit || limit <= 0) {
    return { limit: null, spent: s, remaining: null, percent_used: null, over_budget: false, over_by: 0 };
  }
  const over = s > limit;
  return {
    limit,
    spent: s,
    remaining: limit - s,
    percent_used: Math.round((s / limit) * 1000) / 10,
    over_budget: over,
    over_by: over ? s - limit : 0,
  };
}

/**
 * The shopper's monthly / weekly caps vs what they've actually spent (completed
 * checkouts). Drives the running "₹X of ₹Y this month" indicator on the results
 * screen. No cap set for a window -> limit null, no fabricated number.
 */
export async function getSpendBudgetStatus(): Promise<SpendBudgetStatus> {
  const budget = await getSpendBudget();
  const [monthSpent, weekSpent] = await Promise.all([
    spentWithin(WINDOW.month),
    spentWithin(WINDOW.week),
  ]);
  return {
    budget,
    monthly: windowStatus(budget.monthly, monthSpent),
    weekly: windowStatus(budget.weekly, weekSpent),
  };
}

function balanceComparison(completed: StoredCheckout[], spent: number): BalanceComparison {
  const limits = completed
    .map((s) => s.budgetConstraint?.value ?? s.session.budgetConstraint?.value)
    .filter((v): v is number => typeof v === "number" && v > 0);
  if (limits.length === 0) return { has_budget: false };

  const limit = Math.max(...limits);
  const spentRounded = Math.round(spent * 100) / 100;
  const remaining = Math.round((limit - spentRounded) * 100) / 100;
  const over_budget = spentRounded > limit;
  return {
    has_budget: true,
    limit,
    spent: spentRounded,
    remaining,
    percent_used: limit > 0 ? Math.round((spentRounded / limit) * 10000) / 100 : 0,
    over_budget,
    over_by: over_budget ? Math.round((spentRounded - limit) * 100) / 100 : 0,
  };
}
