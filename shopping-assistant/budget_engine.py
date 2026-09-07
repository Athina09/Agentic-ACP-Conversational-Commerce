"""
Budget engine: single-item filtering + modes, complete-basket budgeting, and
trade-off suggestions.

HARD CONSTRAINT: a basket returned by `optimize_basket` never exceeds
`budget.hard_limit`. That is enforced structurally here, not left to a caller.

`landed_cost()` is the only price this module reasons about — never `product.price`.
"""

from __future__ import annotations

from budget_models import Budget
from landed_cost import landed_cost
from models import Product

_VALID_MODES = {"cheapest", "best_value", "premium"}


def _rating(product: Product) -> float:
    return product.rating if product.rating is not None else 0.0


def _value_score(product: Product) -> float:
    lc = landed_cost(product)
    return (_rating(product) / lc) if lc > 0 else 0.0


# ---------------------------------------------------------------------------
# 3. Single-item budget filtering + modes
# ---------------------------------------------------------------------------

def filter_by_budget(products: list[Product], budget: Budget) -> list[Product]:
    """Drop any product whose landed_cost exceeds hard_limit."""
    if budget is None or budget.hard_limit is None:
        return list(products)
    limit = budget.hard_limit
    return [p for p in products if landed_cost(p) <= limit]


def apply_mode(products: list[Product], mode: str) -> list[Product]:
    """Sort a candidate list by the requested ranking mode. Does not filter."""
    mode = (mode or "best_value").lower()
    if mode not in _VALID_MODES:
        mode = "best_value"
    items = list(products)
    if mode == "cheapest":
        items.sort(key=lambda p: (landed_cost(p), p.title))
    elif mode == "premium":
        # Rating desc, price ignored. Hard-limit is still respected wherever
        # this list is later filtered / consumed (see get_budget_optimized_*).
        items.sort(key=lambda p: (-_rating(p), p.title))
    else:  # best_value
        items.sort(key=lambda p: (-_value_score(p), landed_cost(p), p.title))
    return items


def get_budget_optimized_products(products: list[Product], budget: Budget) -> list[Product]:
    """filter_by_budget + apply_mode(budget.mode)."""
    mode = budget.mode if budget else "best_value"
    return apply_mode(filter_by_budget(products, budget), mode)


# ---------------------------------------------------------------------------
# 4. Complete-basket budgeting
# ---------------------------------------------------------------------------

def optimize_basket(categories: dict[str, list[Product]], budget: Budget) -> dict:
    """
    Greedy allocation: for each category, take the best product (per budget.mode)
    whose landed_cost fits inside the *remaining* budget.

    Returns:
        {
          "status": "ok" | "infeasible",
          "basket": {category: Product},
          "total_cost": float,
          "remaining": float | None,     # None when there is no hard_limit
          "category_failed": str | None,
        }

    A category that cannot be filled stops the run and is named — never skipped.
    """
    mode = budget.mode if budget else "best_value"
    hard_limit = budget.hard_limit if budget else None
    per_item_cap = (
        budget.hard_limit
        if (budget and budget.scope == "per_item" and budget.hard_limit is not None)
        else None
    )

    remaining = hard_limit if hard_limit is not None else float("inf")
    basket: dict[str, Product] = {}
    total = 0.0

    for category, candidates in categories.items():
        ranked = apply_mode(list(candidates), mode)
        chosen: Product | None = None
        chosen_cost = 0.0
        for product in ranked:
            lc = landed_cost(product)
            if per_item_cap is not None and lc > per_item_cap:
                continue
            if lc <= remaining:  # <-- hard-limit enforcement
                chosen = product
                chosen_cost = lc
                break
        if chosen is None:
            return {
                "status": "infeasible",
                "basket": basket,
                "total_cost": round(total, 2),
                "remaining": None if hard_limit is None else round(remaining, 2),
                "category_failed": category,
            }
        basket[category] = chosen
        total += chosen_cost
        remaining -= chosen_cost

    return {
        "status": "ok",
        "basket": basket,
        "total_cost": round(total, 2),
        "remaining": None if hard_limit is None else round(remaining, 2),
        "category_failed": None,
    }


def basket_overage(
    categories: dict[str, list[Product]], budget: Budget
) -> tuple[dict[str, Product], float]:
    """
    Best pick per category *ignoring* the ceiling, plus how far over hard_limit
    that unconstrained basket lands. Used to seed `suggest_tradeoffs` when
    `optimize_basket` reports "infeasible".
    """
    mode = budget.mode if budget else "best_value"
    picks: dict[str, Product] = {}
    total = 0.0
    for category, candidates in categories.items():
        ranked = apply_mode(list(candidates), mode)
        if not ranked:
            continue
        picks[category] = ranked[0]
        total += landed_cost(ranked[0])
    over_by = 0.0
    if budget and budget.hard_limit is not None:
        over_by = round(max(0.0, total - budget.hard_limit), 2)
    return picks, over_by


# ---------------------------------------------------------------------------
# 5. Budget trade-off suggestions
# ---------------------------------------------------------------------------

def suggest_tradeoffs(
    basket: dict[str, Product],
    over_by: float,
    categories: dict[str, list[Product]],
) -> list[dict]:
    """
    For each item in `basket`, find the smallest single downgrade in the same
    category (from the original candidate list) that on its own closes `over_by`.

    Returns a list of {"swap_category", "from" (Product), "to" (Product), "saves"}.
    Only swaps that actually bring the basket within hard_limit are returned:
    `saves >= over_by` guarantees new_total = old_total - saves <= hard_limit.
    """
    if over_by <= 0:
        return []
    suggestions: list[dict] = []
    for category, current in basket.items():
        current_cost = landed_cost(current)
        cheaper = [
            p
            for p in categories.get(category, [])
            if p.id != current.id and landed_cost(p) < current_cost
        ]
        cheaper.sort(key=lambda p: landed_cost(p), reverse=True)  # least drastic first
        for alt in cheaper:
            saves = round(current_cost - landed_cost(alt), 2)
            if saves >= over_by:
                suggestions.append(
                    {
                        "swap_category": category,
                        "from": current,
                        "to": alt,
                        "saves": saves,
                    }
                )
                break
    suggestions.sort(key=lambda s: s["saves"])
    return suggestions


# ---------------------------------------------------------------------------
# Serialization shared by the FastAPI endpoint and the Gemini tool
# ---------------------------------------------------------------------------

def _line(product: Product) -> dict:
    """Product dict annotated with its landed_cost (the number callers must quote)."""
    data = product.model_dump()
    data["landed_cost"] = landed_cost(product)
    return data


def basket_result_payload(
    result: dict, budget: Budget, categories: dict[str, list[Product]]
) -> dict:
    """JSON-ready view of an optimize_basket result, with trade-offs when infeasible."""
    total = result["total_cost"]
    payload: dict = {
        "status": result["status"],
        "mode": budget.mode if budget else "best_value",
        "currency": budget.currency if budget else "INR",
        "hard_limit": budget.hard_limit if budget else None,
        "soft_target": budget.soft_target if budget else None,
        "soft_target_exceeded": bool(
            budget and budget.soft_target is not None and total > budget.soft_target
        ),
        "total_cost": total,
        "remaining": result["remaining"],
        "category_failed": result["category_failed"],
        "basket": {cat: _line(p) for cat, p in result["basket"].items()},
        "note": (
            "landed_cost already includes tax + shipping - discounts. "
            "Report total_cost / remaining / saves exactly as given."
        ),
    }
    if result["status"] == "infeasible":
        picks, over_by = basket_overage(categories, budget)
        swaps = suggest_tradeoffs(picks, over_by, categories)
        payload["over_by"] = over_by
        payload["tradeoffs"] = [
            {
                "swap_category": s["swap_category"],
                "from": _line(s["from"]),
                "to": _line(s["to"]),
                "saves": s["saves"],
            }
            for s in swaps
        ]
    return payload
