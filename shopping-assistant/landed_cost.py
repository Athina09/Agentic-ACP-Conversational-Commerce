"""
Landed cost calculator.

`landed_cost(product)` is the SINGLE SOURCE OF TRUTH for "real price" everywhere
in the Budget Intelligence module. Nothing in this module compares raw listed
`product.price` directly — always route through here.

    landed_cost = base_price + estimated_tax + estimated_shipping - applicable_discount

If the source adapter (UCP / ACP / Quick Commerce / SerpApi) already reported
tax / shipping / discount, those values win. Otherwise we fall back to the crude
placeholder estimates configured in config.py.
"""

from __future__ import annotations

from typing import Any

import config
from models import Product

# Field names a source adapter might use for each component. `normalize()` drops
# unknown keys into `product.specs`, so we look there as well as on the model.
_TAX_KEYS = ("estimated_tax", "tax_amount", "tax", "gst", "gst_amount", "vat")
_TAX_RATE_KEYS = ("tax_percent", "tax_rate", "gst_percent", "gst_rate")
_SHIPPING_KEYS = (
    "estimated_shipping",
    "shipping_fee",
    "shipping_cost",
    "shipping",
    "delivery_fee",
    "delivery_charge",
)
_DISCOUNT_KEYS = (
    "applicable_discount",
    "discount_amount",
    "discount",
    "coupon_discount",
    "instant_discount",
)


def _to_number(value: Any) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, str):
        value = value.replace(",", "").replace("₹", "").replace("INR", "").strip()
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _provided(product: Product, keys: tuple[str, ...]) -> float | None:
    """First numeric value for `keys`, checked on the model then in `specs`."""
    for key in keys:
        if hasattr(product, key):
            num = _to_number(getattr(product, key))
            if num is not None:
                return num
    specs = {str(k).lower(): v for k, v in (product.specs or {}).items()}
    for key in keys:
        if key in specs:
            num = _to_number(specs[key])
            if num is not None:
                return num
    return None


def _estimate_tax(base_price: float) -> float:
    # PLACEHOLDER: flat default rate from config.
    # TODO: plug in real per-merchant / per-category GST slabs and
    # destination-state (IGST vs CGST+SGST) rules here.
    return round(base_price * config.BUDGET_DEFAULT_TAX_PERCENT / 100.0, 2)


def _estimate_shipping(base_price: float, address: dict[str, Any] | None = None) -> float:
    # PLACEHOLDER: flat tiers by order value from config.
    # TODO: plug in real per-merchant carrier rate cards, weight / volumetric
    # pricing, and address-zone lookups here. `address` is already threaded
    # through so the signature stays stable when zone logic lands.
    for cutoff, fee in config.BUDGET_SHIPPING_TIERS:
        if base_price <= cutoff:
            return float(fee)
    return float(config.BUDGET_SHIPPING_FALLBACK)


def landed_cost(product: Product, address: dict[str, Any] | None = None) -> float:
    """Real, all-in cost of one unit of `product` delivered to `address`."""
    base_price = _to_number(product.price) or 0.0
    if base_price <= 0:
        return 0.0

    # --- Tax: use adapter-provided amount, else adapter rate, else estimate ---
    tax = _provided(product, _TAX_KEYS)
    if tax is None:
        rate = _provided(product, _TAX_RATE_KEYS)
        tax = round(base_price * rate / 100.0, 2) if rate is not None else _estimate_tax(base_price)

    # --- Shipping: adapter-provided amount, else estimate --------------------
    shipping = _provided(product, _SHIPPING_KEYS)
    if shipping is None:
        shipping = _estimate_shipping(base_price, address)

    # --- Discount: adapter-provided amount, else none -----------------------
    discount = _provided(product, _DISCOUNT_KEYS) or 0.0

    total = base_price + tax + shipping - discount
    return round(max(total, 0.0), 2)
