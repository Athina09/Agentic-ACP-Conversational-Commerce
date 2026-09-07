"""
Delivery optimization for a multi-item selection (Agentic Shopping layer).

`optimize_delivery` looks at a set of already-chosen products and reports how
they'll actually arrive: how many separate merchants, the slowest item that
gates the whole delivery, and whether consolidating to fewer merchants would
help. It reuses the ETA parser from Discovery — no new time-parsing logic.
"""

from __future__ import annotations

from discovery_service import _eta_seconds
from models import Product


def _fmt(seconds: float | None) -> str | None:
    if seconds is None:
        return None
    if seconds < 3600:
        return f"{round(seconds / 60)} min"
    if seconds < 86400:
        return f"{round(seconds / 3600)} h"
    return f"{round(seconds / 86400)} day"


def optimize_delivery(items: dict[str, Product]) -> dict:
    """
    Delivery picture for `{category: Product}`.

    Returns:
        {
          "merchant_count": int,
          "merchants": [str, ...],
          "slowest": {"category": str, "seller": str, "eta": str} | None,
          "bundle_eta_seconds": float | None,   # gated by the slowest item
          "bundle_eta": str | None,
          "consolidation_hint": str | None,
        }
    """
    if not items:
        return {
            "merchant_count": 0,
            "merchants": [],
            "slowest": None,
            "bundle_eta_seconds": None,
            "bundle_eta": None,
            "consolidation_hint": None,
        }

    merchants: list[str] = []
    slowest_cat: str | None = None
    slowest_seller: str = ""
    slowest_secs: float = -1.0
    any_unknown = False

    for category, product in items.items():
        seller = (product.seller or product.source or "unknown").strip()
        if seller not in merchants:
            merchants.append(seller)
        secs = _eta_seconds(product.delivery_eta)
        if secs is None:
            any_unknown = True
            continue
        if secs > slowest_secs:
            slowest_secs, slowest_cat, slowest_seller = secs, category, seller

    bundle_secs = slowest_secs if slowest_secs >= 0 else None

    hint: str | None = None
    if len(merchants) > 1:
        hint = (
            f"Items ship from {len(merchants)} merchants "
            f"({', '.join(merchants)}). Consolidating to fewer sellers would "
            f"reduce packages and can speed up the slowest leg."
        )
    if any_unknown and hint is None:
        hint = "Some items have no delivery estimate — the bundle ETA may be later than shown."

    return {
        "merchant_count": len(merchants),
        "merchants": merchants,
        "slowest": (
            {"category": slowest_cat, "seller": slowest_seller, "eta": _fmt(bundle_secs)}
            if slowest_cat is not None
            else None
        ),
        "bundle_eta_seconds": bundle_secs,
        "bundle_eta": _fmt(bundle_secs),
        "consolidation_hint": hint,
    }
