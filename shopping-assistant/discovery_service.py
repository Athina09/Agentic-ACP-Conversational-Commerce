"""
Universal product discovery: parallel fan-out, normalize, group, compare.

No scraping. One failing merchant does not fail the search.
"""

from __future__ import annotations

import asyncio
import logging
import re
from typing import Literal

from rapidfuzz import fuzz

from adapters import ADAPTER_TIMEOUT_S, adapter_for
from merchant_registry import Merchant, load_merchants
from models import Product, ProductGroup
from normalize import normalize

logger = logging.getLogger(__name__)

SIMILARITY_THRESHOLD = 85
RefineMode = Literal["cheaper", "faster", "similar"]

# Last grouped results per chat session — used by refine_search.
SESSION_GROUPS: dict[str, dict[str, ProductGroup]] = {}
SESSION_FLAT: dict[str, list[Product]] = {}


async def _search_merchant(merchant: Merchant, query: str, limit: int) -> list[Product]:
    adapter = adapter_for(merchant)
    # Per-adapter override (e.g. merchant_scraper's real browser navigation needs
    # far more than the 5s default) instead of raising the shared timeout for
    # every fast, API-based adapter too.
    timeout = getattr(adapter, "timeout_s", ADAPTER_TIMEOUT_S)
    try:
        raw = await asyncio.wait_for(adapter.search(query, limit), timeout=timeout)
    except TimeoutError:
        logger.warning("merchant timed out id=%s protocol=%s", merchant.merchant_id, merchant.protocol)
        return []
    except Exception:
        logger.exception("merchant failed id=%s protocol=%s", merchant.merchant_id, merchant.protocol)
        return []
    products: list[Product] = []
    for row in raw or []:
        if not isinstance(row, dict):
            continue
        parsed = normalize(row, merchant.protocol, merchant.merchant_id)
        if parsed:
            products.append(parsed)
    return products


async def universal_search(
    query: str,
    limit: int = 10,
    merchants: list[Merchant] | None = None,
) -> list[Product]:
    q = (query or "").strip()
    if not q:
        return []
    per_source = max(1, min(int(limit or 10), 40))
    registry = merchants if merchants is not None else load_merchants()
    if not registry:
        return []
    results = await asyncio.gather(
        *[_search_merchant(merchant, q, per_source) for merchant in registry],
        return_exceptions=True,
    )
    collected: list[Product] = []
    for merchant, result in zip(registry, results, strict=False):
        if isinstance(result, Exception):
            logger.warning(
                "merchant exception id=%s protocol=%s error=%s",
                merchant.merchant_id,
                merchant.protocol,
                result,
            )
            continue
        collected.extend(result)
    return collected


def _match_key(product: Product) -> str:
    brand = (product.brand or product.specs.get("brand") or "").strip().lower()
    title = re.sub(r"[^a-z0-9\s]+", " ", product.title.lower())
    title = re.sub(r"\s+", " ", title).strip()
    return f"{brand} {title}".strip()


def deduplicate_and_group(products: list[Product]) -> list[ProductGroup]:
    """Cluster near-identical titles+brands across sources (rapidfuzz ~85%)."""
    remaining = list(products)
    groups: list[ProductGroup] = []
    gid = 1
    while remaining:
        seed = remaining.pop(0)
        seed_key = _match_key(seed)
        offers = [seed]
        kept: list[Product] = []
        for other in remaining:
            score = fuzz.token_set_ratio(seed_key, _match_key(other))
            if score >= SIMILARITY_THRESHOLD:
                offers.append(other)
            else:
                kept.append(other)
        remaining = kept
        groups.append(
            ProductGroup(
                group_id=f"g-{gid}",
                product_name=seed.title,
                offers=offers,
            )
        )
        gid += 1
    return groups


def _eta_seconds(value: str | None) -> float | None:
    if not value:
        return None
    text = value.lower()
    minutes = re.search(r"(\d+)\s*min", text)
    if minutes:
        return float(minutes.group(1)) * 60
    hours = re.search(r"(\d+)\s*h", text)
    if hours:
        return float(hours.group(1)) * 3600
    days = re.search(r"(\d+)\s*day", text)
    if days:
        return float(days.group(1)) * 86400
    number = re.search(r"(\d+)", text)
    if number:
        return float(number.group(1)) * 86400
    return None


def find_similar(
    product: Product,
    all_products: list[Product],
    limit: int = 5,
    exclude_ids: set[str] | None = None,
) -> list[Product]:
    """Rule-based similar: category + ±20% price + overlapping specs. No embeddings."""
    skip = exclude_ids or set()
    skip.add(product.id)
    category = (product.category or product.specs.get("category") or "").lower()
    low = product.price * 0.8
    high = product.price * 1.2
    product_specs = {
        str(key).lower(): str(value).lower()
        for key, value in (product.specs or {}).items()
        if value not in (None, "")
    }
    scored: list[tuple[int, Product]] = []
    for other in all_products:
        if other.id in skip:
            continue
        other_cat = (other.category or other.specs.get("category") or "").lower()
        if category and other_cat and other_cat != category:
            continue
        if other.price <= 0:
            continue
        if not (low <= other.price <= high):
            continue
        other_specs = {
            str(key).lower(): str(value).lower()
            for key, value in (other.specs or {}).items()
            if value not in (None, "")
        }
        overlap = sum(1 for key, value in product_specs.items() if other_specs.get(key) == value)
        scored.append((overlap, other))
    scored.sort(key=lambda row: (-row[0], abs(row[1].price - product.price)))
    return [row[1] for row in scored[: max(0, limit)]]


def find_cheaper(group: ProductGroup) -> list[Product]:
    return sorted(group.offers, key=lambda item: (item.price if item.price > 0 else 10**12, item.title))


def find_faster(group: ProductGroup) -> list[Product]:
    def key(item: Product) -> tuple[int, float, str]:
        eta = _eta_seconds(item.delivery_eta)
        if eta is None:
            return (1, 10**12, item.title)
        return (0, eta, item.title)

    return sorted(group.offers, key=key)


def find_similar_products(group: ProductGroup, all_products: list[Product]) -> list[Product]:
    representative = group.offers[0]
    exclude = {offer.id for offer in group.offers}
    return find_similar(representative, all_products, limit=5, exclude_ids=exclude)


def remember_groups(session_id: str, groups: list[ProductGroup]) -> None:
    SESSION_GROUPS[session_id] = {group.group_id: group for group in groups}
    SESSION_FLAT[session_id] = [offer for group in groups for offer in group.offers]


def lookup_group(session_id: str, group_id: str) -> ProductGroup | None:
    return SESSION_GROUPS.get(session_id, {}).get(group_id)


async def universal_search_grouped(query: str, limit: int = 10) -> list[ProductGroup]:
    products = await universal_search(query, limit)
    groups = deduplicate_and_group(products)
    return groups[: max(1, min(int(limit or 10), 40))]


def flatten_groups(groups: list[ProductGroup]) -> list[Product]:
    seen: set[str] = set()
    out: list[Product] = []
    for group in groups:
        for offer in group.offers:
            if offer.id in seen:
                continue
            seen.add(offer.id)
            out.append(offer)
    return out
