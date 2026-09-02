"""Over-fetch from product sources, then rank and trim. Never fabricates products."""

from __future__ import annotations

from models import Product, RankedSearchResult, RawProduct
from quick_commerce_client import search_products as qc_search

# Extra sources: append callables with the same (query, limit) -> list[RawProduct] signature.
PRODUCT_SOURCES = [qc_search]


def fetch_products(query: str, requested_count: int) -> list[RawProduct]:
    """Pull more listings than we will show so ranking has a buffer."""
    count = max(1, requested_count)
    limit = count * 3
    collected: list[RawProduct] = []
    seen: set[str] = set()
    for search in PRODUCT_SOURCES:
        try:
            batch = search(query, limit)
        except Exception:
            continue
        for item in batch:
            key = item.buy_url or item.id
            if key in seen:
                continue
            seen.add(key)
            collected.append(item)
    return collected


def rank_and_trim(
    raw_results: list[RawProduct],
    count: int,
    max_price: float | None = None,
) -> list[Product]:
    """In-stock only, rating desc then price asc, then cut to `count`."""
    eligible: list[RawProduct] = []
    for item in raw_results:
        if not item.in_stock:
            continue
        if max_price is not None and item.price > max_price:
            continue
        if item.price <= 0:
            continue
        eligible.append(item)

    eligible.sort(
        key=lambda item: (
            -(item.rating if item.rating is not None else -1.0),
            item.price,
        )
    )
    trimmed = eligible[: max(0, count)]
    return [Product.model_validate(item.model_dump()) for item in trimmed]


def search_ranked(
    query: str,
    requested_count: int,
    max_price: float | None = None,
) -> RankedSearchResult:
    raw = fetch_products(query, requested_count)
    products = rank_and_trim(raw, requested_count, max_price=max_price)
    return RankedSearchResult(
        requested=requested_count,
        found=len(products),
        products=products,
    )
