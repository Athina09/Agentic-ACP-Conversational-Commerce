/**
 * A shopper-set spending budget — a monthly and/or weekly cap they enter from
 * the "Budget" button. Persisted in the app's session KV store (in-memory unless
 * Upstash is configured), keyed by a fixed id since there is no auth.
 *
 * The *actual* spend it's compared against is the sum of completed checkouts,
 * computed in `lib/orders/spend.ts::getSpendBudgetStatus`.
 */

import { getSessionStore } from "@/lib/infrastructure/store";

export type SpendBudget = {
  /** Rupees. 0 / undefined means "no cap for that window". */
  monthly?: number;
  weekly?: number;
};

const KEY = "spend-budget:self";

export async function getSpendBudget(): Promise<SpendBudget> {
  try {
    const stored = await getSessionStore<SpendBudget>().get(KEY);
    return stored ?? {};
  } catch {
    return {};
  }
}

export async function setSpendBudget(next: SpendBudget): Promise<SpendBudget> {
  const clean: SpendBudget = {};
  if (typeof next.monthly === "number" && next.monthly > 0) clean.monthly = Math.round(next.monthly);
  if (typeof next.weekly === "number" && next.weekly > 0) clean.weekly = Math.round(next.weekly);
  await getSessionStore<SpendBudget>().set(KEY, clean);
  return clean;
}
