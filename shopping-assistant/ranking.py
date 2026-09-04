"""Over-fetch from product sources, then rank and trim. Never fabricates products."""

from __future__ import annotations

import re

from models import Product, RankedSearchResult, RawProduct
from quick_commerce_client import search_products as qc_search

PRODUCT_SOURCES = [qc_search]

_STOP = {
    "the",
    "and",
    "for",
    "with",
    "under",
    "top",
    "best",
    "from",
}

_ALIASES = {
    "earphone": ("earphone", "earphones", "earbud", "earbuds", "headphone", "buds", "tws"),
    "earphones": ("earphone", "earphones", "earbud", "earbuds", "headphone", "buds", "tws"),
    "earbuds": ("earphone", "earphones", "earbud", "earbuds", "headphone", "buds", "tws"),
}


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


def _query_tokens(query: str) -> list[str]:
    return [token for token in re.findall(r"[a-z0-9]+", query.lower()) if len(token) >= 3 and token not in _STOP]


def _title_matches(title: str, tokens: list[str]) -> bool:
    if not tokens:
        return True
    hay = title.lower()
    hits = 0
    for token in tokens:
        needles = _ALIASES.get(token, (token,))
        if any(needle in hay for needle in needles):
            hits += 1
    return hits >= max(1, (len(tokens) + 1) // 2)


def rank_and_trim(
    raw_results: list[RawProduct],
    count: int,
    max_price: float | None = None,
    query: str = "",
) -> list[Product]:
    """In-stock only, prefer titles that match the ask, rating desc then price asc."""
    tokens = _query_tokens(query)
    eligible: list[RawProduct] = []
    for item in raw_results:
        if item.in_stock is False:
            continue
        if max_price is not None and item.price > max_price:
            continue
        if item.price <= 0:
            continue
        if not _title_matches(item.title, tokens):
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
    products = rank_and_trim(raw, requested_count, max_price=max_price, query=query)
    return RankedSearchResult(
        requested=requested_count,
        found=len(products),
        products=products,
    )
