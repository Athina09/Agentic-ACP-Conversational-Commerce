"""
Spend Dashboard analytics — read-only aggregations over the Transaction store,
plus a budget-vs-actual comparison that reuses the existing Budget /
SpendTracker rather than duplicating any budget logic.

Every number here comes from a real Transaction / Budget / SpendTracker record.
When there's nothing to show, callers get zeros / empty dicts / {"has_budget":
False} — never a fabricated figure.
"""

from __future__ import annotations

from collections import OrderedDict, defaultdict
from datetime import datetime, timedelta, timezone

from budget_models import get_budget
from spend_tracker import get_tracker
from transaction_models import Transaction
from transaction_store import query_transactions, recent_transactions

Period = str  # "week" | "month" | "all"

_WINDOW = {"week": timedelta(days=7), "month": timedelta(days=30)}


def _since(period: Period) -> datetime | None:
    window = _WINDOW.get((period or "month").lower())
    if window is None:
        return None
    return datetime.now(timezone.utc) - window


def _load(user_id: str, period: Period) -> list[Transaction]:
    return query_transactions(user_id, _since(period))


def _round_dict(d: dict[str, float]) -> dict[str, float]:
    return {k: round(v, 2) for k, v in d.items()}


# --- aggregations -----------------------------------------------------------

def get_spend_by_category(user_id: str, period: Period) -> dict[str, float]:
    totals: dict[str, float] = defaultdict(float)
    for t in _load(user_id, period):
        totals[t.category or "uncategorized"] += t.amount
    # Descending by spend so the frontend can render without re-sorting.
    return _round_dict(dict(sorted(totals.items(), key=lambda kv: kv[1], reverse=True)))


def get_spend_by_merchant(user_id: str, period: Period) -> dict[str, float]:
    totals: dict[str, float] = defaultdict(float)
    for t in _load(user_id, period):
        totals[t.merchant or "unknown"] += t.amount
    return _round_dict(dict(sorted(totals.items(), key=lambda kv: kv[1], reverse=True)))


def get_spend_trend(user_id: str, period: Period) -> list[dict]:
    """[{date: 'YYYY-MM-DD', total: float}, ...] grouped by day, ascending.

    For "week"/"month" every day in the window is present (0.0 when nothing was
    spent) so a line chart doesn't imply activity on the wrong dates. For "all"
    only days with transactions appear.
    """
    txns = _load(user_id, period)
    by_day: dict[str, float] = defaultdict(float)
    for t in txns:
        by_day[t.timestamp.astimezone(timezone.utc).date().isoformat()] += t.amount

    since = _since(period)
    if since is None:
        ordered = OrderedDict(sorted(by_day.items()))
        return [{"date": d, "total": round(v, 2)} for d, v in ordered.items()]

    out: list[dict] = []
    day = since.date()
    today = datetime.now(timezone.utc).date()
    while day <= today:
        key = day.isoformat()
        out.append({"date": key, "total": round(by_day.get(key, 0.0), 2)})
        day += timedelta(days=1)
    return out


def get_recent_transactions(user_id: str, limit: int = 20) -> list[Transaction]:
    return recent_transactions(user_id, limit)


# --- budget vs actual -----------------------------------------------------

def get_balance_comparison(user_id: str) -> dict:
    """
    Active hard_limit vs committed spend. When the user has no hard_limit set,
    returns exactly {"has_budget": False} — no invented ceiling.
    """
    budget = get_budget(user_id)
    if budget is None or budget.hard_limit is None:
        return {"has_budget": False}

    limit = round(float(budget.hard_limit), 2)
    spent = round(float(get_tracker(user_id).committed), 2)
    remaining = round(limit - spent, 2)
    over_budget = spent > limit
    percent_used = round((spent / limit) * 100, 2) if limit > 0 else 0.0

    return {
        "has_budget": True,
        "limit": limit,
        "spent": spent,
        "remaining": remaining,
        "percent_used": percent_used,
        "over_budget": over_budget,
        "over_by": round(spent - limit, 2) if over_budget else 0.0,
    }


# --- one-call dashboard payload -----------------------------------------------

def spend_dashboard(user_id: str, period: Period = "month") -> dict:
    txns = _load(user_id, period)
    total_spent = round(sum(t.amount for t in txns), 2)
    return {
        "user_id": user_id,
        "period": (period or "month").lower(),
        "total_spent": total_spent,
        "by_category": get_spend_by_category(user_id, period),
        "by_merchant": get_spend_by_merchant(user_id, period),
        "trend": get_spend_trend(user_id, period),
        "balance_comparison": get_balance_comparison(user_id),
        "recent_transactions": [
            t.model_dump(mode="json") for t in get_recent_transactions(user_id, 20)
        ],
    }
