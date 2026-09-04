"""
ACP adapter.

TODO: plug in the merchant's ACP search URL in merchants.json and confirm the
request/response envelope from their ACP integration docs. Until then an empty
endpoint_url skips this merchant without failing the fan-out.
"""

from __future__ import annotations

import logging

from merchant_registry import Merchant

from adapters._http import api_key_for, extract_list, http_json

logger = logging.getLogger(__name__)


class AcpAdapter:
    def __init__(self, merchant: Merchant) -> None:
        self.merchant = merchant

    async def search(self, query: str, limit: int) -> list[dict]:
        url = self.merchant.endpoint_url.strip()
        if not url:
            logger.info("ACP merchant %s has empty endpoint_url — skipped", self.merchant.merchant_id)
            return []
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        key = api_key_for(self.merchant)
        if key:
            headers["Authorization"] = f"Bearer {key}"
            headers["X-API-Key"] = key
        # TODO: replace path/body with the official ACP product-search contract.
        payload = await http_json(
            "POST",
            url,
            headers=headers,
            json_body={"query": query, "limit": max(1, min(limit, 50))},
        )
        if payload is None:
            return []
        items = extract_list(payload, "products", "items", "results")
        for item in items:
            item["_merchant_id"] = self.merchant.merchant_id
            item["_protocol"] = "acp"
        return items
