"""
UCP adapter.

TODO: set merchants.json endpoint_url to the merchant origin that publishes
GET /.well-known/ucp (example: https://shop.example). Search path below matches
this repo's Next.js UCP catalog search. Confirm path + body against merchant docs.
"""

from __future__ import annotations

import logging

from merchant_registry import Merchant

from adapters._http import api_key_for, extract_list, http_json

logger = logging.getLogger(__name__)


class UcpAdapter:
    def __init__(self, merchant: Merchant) -> None:
        self.merchant = merchant

    async def _search_url(self) -> str | None:
        origin = self.merchant.endpoint_url.rstrip("/")
        if not origin:
            logger.info("UCP merchant %s has empty endpoint_url — skipped", self.merchant.merchant_id)
            return None
        if "catalog/search" in origin:
            return origin
        # Prefer well-known discovery when the origin is a site root.
        profile = await http_json("GET", f"{origin}/.well-known/ucp")
        if isinstance(profile, dict):
            for key in ("catalog_search", "search", "catalog"):
                value = profile.get(key)
                if isinstance(value, str) and value.startswith("http"):
                    return value
                nested = profile.get("capabilities")
                if isinstance(nested, dict) and isinstance(nested.get(key), str):
                    return nested[key]
        return f"{origin}/api/ucp/catalog/search"

    async def search(self, query: str, limit: int) -> list[dict]:
        url = await self._search_url()
        if not url:
            return []
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        key = api_key_for(self.merchant)
        if key:
            headers["Authorization"] = f"Bearer {key}"
        # TODO: confirm request body against the merchant's UCP catalog.search spec.
        payload = await http_json(
            "POST",
            url,
            headers=headers,
            json_body={
                "query": query,
                "pagination": {"limit": max(1, min(limit, 50))},
            },
        )
        if payload is None:
            return []
        items = extract_list(payload, "products", "items", "results")
        for item in items:
            item["_merchant_id"] = self.merchant.merchant_id
            item["_protocol"] = "ucp"
        return items
