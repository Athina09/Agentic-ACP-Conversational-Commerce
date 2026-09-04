"""
Map each protocol's field names onto Product.

TODO: tighten aliases once UCP/ACP merchant response docs are in hand.
SerpApi mapping is locked to the public Google Shopping fields.
"""

from __future__ import annotations

from typing import Any

from models import Product


def _as_str(value: Any, default: str = "") -> str:
    if value is None:
        return default
    return str(value).strip() or default


def _as_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, str):
        cleaned = value.replace(",", "").replace("₹", "").replace("rs", "").replace("INR", "").strip()
        value = cleaned
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _first(*values: Any) -> Any:
    for value in values:
        if value is None or value == "":
            continue
        return value
    return None


def _ucp_price(raw: dict[str, Any]) -> float:
    """
    This repo's UCP catalog uses INR minor units (paise) on price.amount.
    TODO: confirm other merchants; if they send rupees, skip the /100 conversion.
    """
    price_obj = raw.get("price")
    if isinstance(price_obj, dict):
        amount = _as_float(price_obj.get("amount") or price_obj.get("value"))
        if amount is None:
            return 0.0
        currency = _as_str(price_obj.get("currency"), "INR").upper()
        if currency == "INR" and amount >= 100 and float(amount).is_integer():
            return round(amount / 100, 2)
        return amount
    return _as_float(raw.get("price")) or 0.0


def normalize(raw_product: dict, source_protocol: str, merchant_id: str = "") -> Product | None:
    protocol = (source_protocol or raw_product.get("_protocol") or "quick_commerce").strip().lower()
    merchant_id = merchant_id or _as_str(raw_product.get("_merchant_id")) or protocol

    if protocol == "serpapi":
        title = _as_str(raw_product.get("title"))
        if not title:
            return None
        price = _as_float(raw_product.get("extracted_price") or raw_product.get("price")) or 0.0
        product_id = _as_str(
            raw_product.get("product_id") or raw_product.get("position") or title.lower().replace(" ", "-")[:48]
        )
        return Product(
            id=f"serp-{product_id}",
            title=title,
            price=price,
            currency="INR",
            rating=_as_float(raw_product.get("rating")),
            in_stock=None,
            delivery_eta=None,
            seller=_as_str(raw_product.get("source") or raw_product.get("seller")),
            image_url=_as_str(raw_product.get("thumbnail") or raw_product.get("image")),
            buy_url=_as_str(
                raw_product.get("link")
                or raw_product.get("product_link")
                or raw_product.get("offers_link")
            ),
            specs={"brand": _as_str(raw_product.get("source"))},
            source=merchant_id,
            source_type="serpapi",
            brand=_as_str(raw_product.get("source")) or None,
            category=_as_str(raw_product.get("tag")) or None,
        )

    title = _as_str(
        _first(
            raw_product.get("title"),
            raw_product.get("name"),
            raw_product.get("product_name"),
        )
    )
    if not title:
        return None

    if protocol == "ucp":
        price = _ucp_price(raw_product)
        currency = "INR"
        price_obj = raw_product.get("price")
        if isinstance(price_obj, dict):
            currency = _as_str(price_obj.get("currency"), "INR")
    else:
        price = _as_float(
            _first(
                raw_product.get("price"),
                raw_product.get("offer_price"),
                raw_product.get("sale_price"),
                raw_product.get("mrp"),
            )
        ) or 0.0
        currency = _as_str(raw_product.get("currency"), "INR")

    images = raw_product.get("images") if isinstance(raw_product.get("images"), list) else []
    image = _as_str(
        _first(
            raw_product.get("image_url"),
            raw_product.get("image"),
            raw_product.get("thumbnail"),
            images[0] if images else None,
        )
    )
    buy_url = _as_str(
        _first(
            raw_product.get("buy_url"),
            raw_product.get("deeplink"),
            raw_product.get("url"),
            raw_product.get("product_url"),
            raw_product.get("link"),
        )
    )
    seller = _as_str(
        _first(
            raw_product.get("seller"),
            raw_product.get("merchant"),
            raw_product.get("ships_from"),
            merchant_id,
        )
    )
    brand = _as_str(raw_product.get("brand")) or None
    category = _as_str(raw_product.get("category")) or None
    available = raw_product.get("available")
    in_stock: bool | None
    if "in_stock" in raw_product:
        in_stock = bool(raw_product.get("in_stock"))
    elif available is False:
        in_stock = False
    elif available is True:
        in_stock = True
    else:
        in_stock = True

    product_id = _as_str(
        _first(raw_product.get("id"), raw_product.get("sku"), raw_product.get("product_id"), title.lower())
    )
    specs = raw_product.get("specs") if isinstance(raw_product.get("specs"), dict) else {}
    if brand:
        specs = {**specs, "brand": brand}
    if category:
        specs = {**specs, "category": category}

    return Product(
        id=f"{protocol}-{product_id}",
        title=title,
        price=price,
        currency=currency,
        rating=_as_float(raw_product.get("rating")),
        in_stock=in_stock,
        image_url=image,
        buy_url=buy_url,
        delivery_eta=_as_str(raw_product.get("delivery_eta") or raw_product.get("eta")) or None,
        seller=seller,
        specs=specs,
        source=merchant_id,
        source_type=protocol,
        brand=brand,
        category=category,
    )
