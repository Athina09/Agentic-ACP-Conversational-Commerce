"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Wallet } from "lucide-react";

type WindowStatus = {
  limit: number | null;
  spent: number;
  remaining: number | null;
  percent_used: number | null;
  over_budget: boolean;
  over_by: number;
};
type Status = {
  budget: { monthly?: number; weekly?: number };
  monthly: WindowStatus;
  weekly: WindowStatus;
};

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/**
 * "Budget" control + running spend indicator. Set a monthly / weekly cap; it
 * then shows how much of it you've spent (completed orders) wherever this sits —
 * e.g. next to the search "trace" on the results screen.
 */
export function BudgetTracker({
  compact = false,
  refreshKey,
}: {
  compact?: boolean;
  /** Change this (e.g. to "paid" after a checkout) to re-pull spend. */
  refreshKey?: string;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [monthly, setMonthly] = useState("");
  const [weekly, setWeekly] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/spend-budget");
      if (!res.ok) throw new Error("Could not load your budget. Try again.");
      const data = (await res.json()) as Status;
      setStatus(data);
      setMonthly(data.budget.monthly ? String(data.budget.monthly) : "");
      setWeekly(data.budget.weekly ? String(data.budget.weekly) : "");
    } catch {
      setError("Could not load your budget. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const save = async () => {
    if (saving) return;
    if ([monthly, weekly].some((value) => value.trim() && (!Number.isFinite(Number(value)) || Number(value) < 0))) {
      setError("Enter a valid budget of zero or more. Zero removes a limit.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/spend-budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthly: Number(monthly) || 0,
          weekly: Number(weekly) || 0,
        }),
      });
      if (!res.ok) throw new Error("Could not save your budget. Please try again.");
      if (res.ok) {
        setStatus((await res.json()) as Status);
        setEditing(false);
        // Let the dashboard's "Budget vs actual" chart re-pull and re-draw.
        try {
          window.dispatchEvent(new CustomEvent("spend-budget-changed"));
        } catch {
          /* SSR / no window */
        }
      }
    } catch {
      setError("Could not save your budget. Your changes have not been saved.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> budget…
      </div>
    );
  }

  const hasAny = Boolean(status?.budget.monthly || status?.budget.weekly);

  return (
    <div className={compact ? "text-xs" : "text-sm"}>
      {error ? <p role="alert" className="mb-2 text-xs text-destructive">{error} {!status ? <button type="button" onClick={() => void load()} className="underline">Retry</button> : null}</p> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Wallet className="h-3.5 w-3.5" />
          {hasAny ? "Budget" : "Set a budget"}
        </button>

        {!editing && status ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {status.monthly.limit ? (
              <MiniBar label="This month" w={status.monthly} />
            ) : (
              <span className="text-[11px] text-muted-foreground">
                This month: <span className="font-medium text-foreground">{inr(status.monthly.spent)}</span>
              </span>
            )}
            {status.weekly.limit ? (
              <MiniBar label="This week" w={status.weekly} />
            ) : (
              <span className="text-[11px] text-muted-foreground">
                This week: <span className="font-medium text-foreground">{inr(status.weekly.spent)}</span>
              </span>
            )}
          </div>
        ) : null}
      </div>

      {editing ? (
        <div className="mt-2 flex flex-wrap items-end gap-3 rounded-xl border border-black/[0.08] bg-white p-3">
          <Field label="Monthly budget (₹)" value={monthly} onChange={setMonthly} />
          <Field label="Weekly budget (₹)" value={weekly} onChange={setWeekly} />
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MiniBar({ label, w }: { label: string; w: WindowStatus }) {
  const pct = Math.min(100, Math.max(0, w.percent_used ?? 0));
  const color = w.over_budget ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-black/[0.08]">
        <span className={`absolute inset-y-0 left-0 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </span>
      <span className={`text-[11px] font-medium ${w.over_budget ? "text-red-600" : "text-foreground"}`}>
        {inr(w.spent)}/{inr(w.limit ?? 0)}
        {w.over_budget ? ` · ${inr(w.over_by)} over` : ""}
      </span>
    </span>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="text-[11px] text-muted-foreground">
      {label}
      <div className="mt-0.5 flex items-center rounded-lg border border-black/[0.1] bg-white px-2">
        <span className="text-muted-foreground">₹</span>
        <input
          type="number"
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0"
          className="w-20 px-1 py-1.5 text-sm outline-none"
        />
      </div>
    </label>
  );
}
