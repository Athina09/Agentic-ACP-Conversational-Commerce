"""
Quick Commerce HTTP client.

Plug-in points (adjust once you share the real API docs):
  - QUICK_COMMERCE_API_URL  → base host, e.g. https://api.quickcommerceapi.com
  - QUICK_COMMERCE_API_KEY  → sent as X-API-Key
  - SEARCH_PATH             → currently /v1/search (placeholder path)
  - _parse_payload()        → map the real JSON fields onto RawProduct
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

import config
from models import RawProduct

logger = logging.getLogger(__name__)

SEARCH_TIMEOUT_S = 5.0
# TODO: confirm path + query params against the official Quick Commerce docs.
SEARCH_PATH = "/v1/search"


class QuickCommerceError(Exception):
    pass


def _as_float(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _as_str(value: Any, default: str = "") -> str:
    if value is None:
        return default
    return str(value).strip() or default


def _parse_item(raw: dict[str, Any], index: int) -> RawProduct | None:
    """
    Best-effort parser for a single listing.

    TODO: replace field names with the official schema. Common aliases below
    match many catalog APIs (including Quick Commerce-style offer_price / deeplink).
    """
    title = _as_str(raw.get("name") or raw.get("title") or raw.get("product_name"))
    if not title:
        return None

    brand = _as_str(raw.get("brand"))
    if brand and brand.lower() not in title.lower():
        title = f"{brand} {title}"

    product_id = _as_str(raw.get("id") or raw.get("sku") or raw.get("product_id") or f"qc-{index}")
    price = _as_float(raw.get("offer_price") or raw.get("price") or raw.get("sale_price") or raw.get("mrp"))
    images = raw.get("images") if isinstance(raw.get("images"), list) else []
    image = _as_str(raw.get("image_url") or raw.get("image") or (images[0] if images else ""))
    buy_url = _as_str(raw.get("buy_url") or raw.get("deeplink") or raw.get("url") or raw.get("product_url"))
    platform = raw.get("platform") if isinstance(raw.get("platform"), dict) else {}
    sla = platform.get("sla") if isinstance(platform, dict) else None
    eta = _as_str(sla or raw.get("delivery_eta") or raw.get("eta")) or None
    available = raw.get("available")
    inventory = raw.get("inventory")
    in_stock = True
    if available is False:
        in_stock = False
    elif isinstance(inventory, (int, float)) and inventory <= 0:
        in_stock = False

    rating_raw = raw.get("rating")
    rating = _as_float(rating_raw) if rating_raw is not None else None

    return RawProduct(
        id=product_id,
        title=title,
        price=price,
        currency=_as_str(raw.get("currency"), "INR"),
        rating=rating,
        in_stock=in_stock,
        image_url=image,
        buy_url=buy_url,
        delivery_eta=eta,
        source="quick_commerce",
        extra={"raw_keys": sorted(raw.keys())},
    )


def _extract_items(payload: Any) -> list[dict[str, Any]]:
    """
    TODO: lock this to the official response envelope.

    Tries:
      data.products[]  (Quick Commerce style)
      products[]
      results[]
      items[]
      top-level list
    """
    if isinstance(payload, list):
        return [row for row in payload if isinstance(row, dict)]
    if not isinstance(payload, dict):
        return []
    data = payload.get("data")
    if isinstance(data, dict) and isinstance(data.get("products"), list):
        return [row for row in data["products"] if isinstance(row, dict)]
    for key in ("products", "results", "items", "data"):
        value = payload.get(key)
        if isinstance(value, list):
            return [row for row in value if isinstance(row, dict)]
    return []


def search_products(query: str, limit: int) -> list[RawProduct]:
    """
    Search the Quick Commerce catalog.

    Returns an empty list on timeout / HTTP / parse errors so ranking can
    report a shortfall instead of crashing the chat turn.
    """
    q = (query or "").strip()
    if not q:
        return []
    if not config.QUICK_COMMERCE_API_KEY:
        logger.warning("QUICK_COMMERCE_API_KEY is empty — skipping live search")
        return []

    base = config.QUICK_COMMERCE_API_URL.rstrip("/")
    url = f"{base}{SEARCH_PATH}"
    params = {
        "q": q,
        "limit": max(1, min(limit, 50)),
        "platform": config.QUICK_COMMERCE_PLATFORM,
        "lat": config.QUICK_COMMERCE_LAT,
        "lon": config.QUICK_COMMERCE_LON,
    }
    headers = {
        "Accept": "application/json",
        # TODO: confirm header name (X-API-Key vs Authorization) from the real docs.
        "X-API-Key": config.QUICK_COMMERCE_API_KEY,
    }

    try:
        with httpx.Client(timeout=SEARCH_TIMEOUT_S) as client:
            response = client.get(url, params=params, headers=headers)
            response.raise_for_status()
            payload = response.json()
    except httpx.TimeoutException:
        logger.warning("Quick Commerce search timed out after %ss query=%s", SEARCH_TIMEOUT_S, q)
        return []
    except httpx.HTTPStatusError as exc:
        logger.warning("Quick Commerce HTTP %s query=%s", exc.response.status_code, q)
        return []
    except httpx.HTTPError as exc:
        logger.warning("Quick Commerce request failed query=%s error=%s", q, exc)
        return []
    except ValueError:
        logger.warning("Quick Commerce returned non-JSON for query=%s", q)
        return []

    products: list[RawProduct] = []
    for index, item in enumerate(_extract_items(payload)):
        parsed = _parse_item(item, index)
        if parsed:
            products.append(parsed)
        if len(products) >= limit:
            break
    return products
