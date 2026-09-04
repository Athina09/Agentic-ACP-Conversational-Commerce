"""
Quick Commerce adapter — wraps the existing sync client.

Uses asyncio.to_thread so the 5s client timeout does not block the event loop.
"""

from __future__ import annotations

import asyncio
import logging

from merchant_registry import Merchant

from quick_commerce_client import search_products as qc_search

logger = logging.getLogger(__name__)


class QuickCommerceAdapter:
    def __init__(self, merchant: Merchant) -> None:
        self.merchant = merchant

    async def search(self, query: str, limit: int) -> list[dict]:
        try:
            rows = await asyncio.to_thread(qc_search, query, limit)
        except Exception:
            logger.exception("quick_commerce adapter failed merchant=%s", self.merchant.merchant_id)
            return []
        out: list[dict] = []
        for row in rows:
            payload = row.model_dump()
            payload["_merchant_id"] = self.merchant.merchant_id
            payload["_protocol"] = "quick_commerce"
            out.append(payload)
        return out
