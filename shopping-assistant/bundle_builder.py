"""
Bundle Intelligence — one high-level request ("outfit", "travel kit", "wedding
shopping") decomposed into the right sub-categories and filled from real
candidates.

This module ORCHESTRATES; it writes no allocation, ranking, or delivery logic:

  * category decomposition   -> bundle_templates (config file)
  * candidates per category  -> discovery_service.universal_search  (Discovery)
  * in-budget allocation     -> budget_engine.optimize_basket        (Budget Intelligence)
  * delivery picture         -> delivery_optimizer.optimize_delivery (Agentic Shopping)

A category is never silently dropped: if nothing fits, the Bundle comes back
status="infeasible" with category_failed set.
"""

from __future__ import annotations

import uuid

from budget_engine import _value_score, apply_mode, optimize_basket
from budget_models import Budget
from bundle_models import Bundle, UserProfile
from bundle_templates import get_template, is_supported, list_bundle_types
from delivery_optimizer import optimize_delivery
from discovery_service import _eta_seconds, universal_search
from landed_cost import landed_cost
from models import Product

_CANDIDATES_PER_CATEGORY = 10


class UnsupportedBundleType(ValueError):
    """Raised for a bundle_type that isn't in BUNDLE_TEMPLATES."""


def _query_for(category: str) -> str:
    """`toiletries_kit` -> `toiletries kit`."""
    return category.replace("_", " ").strip()


def _bias_for_profile(candidates: list[Product], profile: UserProfile | None) -> list[Product]:
    """
    Stable re-order that floats profile matches to the front WITHOUT changing the
    value ranking otherwise — a tie-break only. `optimize_basket` still applies
    the budget mode on top of this order.
    """
    if not profile or (not profile.preferred_brands and not profile.preferred_colors):
        return candidates
    brands = {b.strip().lower() for b in profile.preferred_brands if b.strip()}
    colors = {c.strip().lower() for c in profile.preferred_colors if c.strip()}

    def score(p: Product) -> int:
        hay = f"{p.brand or ''} {p.title} {p.specs.get('color', '')}".lower()
        s = 0
        if brands and ((p.brand or "").lower() in brands or any(b in hay for b in brands)):
            s -= 2
        if colors and any(c in hay for c in colors):
            s -= 1
        return s

    return sorted(candidates, key=score)  # stable: ties keep discovery order


async def _candidates(categories: list[str], profile: UserProfile | None) -> dict[str, list[Product]]:
    out: dict[str, list[Product]] = {}
    for category in categories:
        found = await universal_search(_query_for(category), _CANDIDATES_PER_CATEGORY)
        out[category] = _bias_for_profile(found, profile)
    return out


def _sum_landed(items: dict[str, Product]) -> float:
    return round(sum(landed_cost(p) for p in items.values()), 2)


async def build_bundle(
    bundle_type: str,
    budget: Budget | None = None,
    profile: UserProfile | None = None,
) -> Bundle:
    """
    Standard bundle. Decompose -> discover per category -> (with a budget) hand
    the whole thing to optimize_basket; (without one) take the best-value pick
    per category. Any empty / unaffordable category -> status="infeasible".
    """
    categories = get_template(bundle_type)
    if categories is None:
        raise UnsupportedBundleType(
            f"unknown bundle type {bundle_type!r}; supported: {', '.join(list_bundle_types())}"
        )

    bundle_id = f"bnd_{uuid.uuid4().hex[:12]}"
    per_category = await _candidates(categories, profile)

    if budget is not None:
        # Exactly the Budget Intelligence basket problem — reuse it verbatim.
        result = optimize_basket(per_category, budget)
        items: dict[str, Product] = dict(result["basket"])
        if result["status"] != "ok":
            return Bundle(
                id=bundle_id,
                type=bundle_type,
                items=items,
                total=float(result["total_cost"]),
                status="infeasible",
                category_failed=result["category_failed"],
            )
        return Bundle(
            id=bundle_id,
            type=bundle_type,
            items=items,
            total=float(result["total_cost"]),
            status="ok",
        )

    # No budget: best-value pick per category. Reuse the Budget Intelligence
    # value score; a *stable* sort on it keeps the profile bias order as the
    # tie-break (apply_mode's title tie-break would otherwise discard it).
    items = {}
    for category, candidates in per_category.items():
        if not candidates:
            return Bundle(
                id=bundle_id,
                type=bundle_type,
                items=items,
                total=_sum_landed(items),
                status="infeasible",
                category_failed=category,
            )
        items[category] = sorted(candidates, key=lambda p: -_value_score(p))[0]

    return Bundle(
        id=bundle_id,
        type=bundle_type,
        items=items,
        total=_sum_landed(items),
        status="ok",
    )


async def build_emergency_bundle(need: str, budget: Budget | None = None) -> Bundle:
    """
    Last-minute variant. Same pipeline, different sort priority: fastest in-stock
    option per category, value ranking skipped. Still respects budget.hard_limit.
    """
    known = (need or "").strip().lower()
    if is_supported(known):
        categories = (get_template(known) or [])[:2] or ["essentials_only"]
        search_terms = {c: _query_for(c) for c in categories}
    else:
        categories = ["essentials_only"]
        search_terms = {"essentials_only": (need or "").strip() or "essentials"}

    bundle_id = f"bnd_{uuid.uuid4().hex[:12]}"
    hard_limit = budget.hard_limit if budget else None
    remaining = hard_limit if hard_limit is not None else float("inf")

    items: dict[str, Product] = {}
    total = 0.0
    for category in categories:
        found = await universal_search(search_terms[category], _CANDIDATES_PER_CATEGORY)
        # In stock first, then soonest ETA (unknown ETA sorts last).
        ranked = sorted(
            [p for p in found if p.in_stock is not False],
            key=lambda p: (_eta_seconds(p.delivery_eta) if _eta_seconds(p.delivery_eta) is not None else float("inf")),
        )
        chosen: Product | None = None
        for product in ranked:
            lc = landed_cost(product)
            if lc <= remaining:
                chosen = product
                total += lc
                remaining -= lc
                break
        if chosen is None:
            return Bundle(
                id=bundle_id,
                type=f"emergency:{known or need}",
                items=items,
                total=round(total, 2),
                status="infeasible",
                category_failed=category,
            )
        items[category] = chosen

    return Bundle(
        id=bundle_id,
        type=f"emergency:{known or need}",
        items=items,
        total=round(total, 2),
        status="ok",
    )


def add_delivery_summary(bundle: Bundle) -> Bundle:
    """Attach `optimize_delivery(bundle.items)` to `bundle.delivery_summary`."""
    if bundle.items:
        bundle.delivery_summary = optimize_delivery(bundle.items)
    return bundle
