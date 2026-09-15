"""Protocol adapters — one module per protocol, not per merchant."""

from __future__ import annotations

from typing import Protocol

from merchant_registry import Merchant

from adapters.acp_adapter import AcpAdapter
from adapters.merchant_scraper_adapter import MerchantScraperAdapter
from adapters.quick_commerce_adapter import QuickCommerceAdapter
from adapters.serpapi_adapter import SerpApiAdapter
from adapters.ucp_adapter import UcpAdapter

ADAPTER_TIMEOUT_S = 5.0


class ProductAdapter(Protocol):
    async def search(self, query: str, limit: int) -> list[dict]:
        """Return raw listing dicts. Empty list on skip/error is fine."""


def adapter_for(merchant: Merchant) -> ProductAdapter:
    if merchant.protocol == "ucp":
        return UcpAdapter(merchant)
    if merchant.protocol == "acp":
        return AcpAdapter(merchant)
    if merchant.protocol == "quick_commerce":
        return QuickCommerceAdapter(merchant)
    if merchant.protocol == "serpapi":
        return SerpApiAdapter(merchant)
    if merchant.protocol == "merchant_scraper":
        return MerchantScraperAdapter(merchant)
    raise ValueError(f"unsupported protocol {merchant.protocol}")
