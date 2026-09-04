"""
SerpApi / Google Shopping adapter.

This is a licensed search API, not HTML scraping.

TODO: put SERPAPI_API_KEY in .env. Default URL is https://serpapi.com/search.json
with engine=google_shopping. If you use SearchAPI.io instead, set endpoint_url
to https://www.searchapi.io/api/v1/search and api_key_env to SEARCHAPI_API_KEY.
"""

from __future__ import annotations

import logging

from merchant_registry import Merchant

from adapters._http import api_key_for, extract_list, http_json

logger = logging.getLogger(__name__)


class SerpApiAdapter:
    def __init__(self, merchant: Merchant) -> None:
        self.merchant = merchant

    async def search(self, query: str, limit: int) -> list[dict]:
        url = self.merchant.endpoint_url.strip() or "https://serpapi.com/search.json"
        key = api_key_for(self.merchant)
        if not key:
            logger.warning("SerpApi key env %s is empty — skipped", self.merchant.api_key_env)
            return []
        params = {
            "engine": "google_shopping",
            "q": query,
            "gl": "in",
            "hl": "en",
            "num": max(1, min(limit, 40)),
        }
        # SerpApi uses api_key; SearchAPI.io uses api_key as well.
        params["api_key"] = key
        payload = await http_json("GET", url, params=params)
        if payload is None:
            return []
        items = extract_list(payload, "shopping_results", "organic_results", "results")
        for item in items[:limit]:
            item["_merchant_id"] = self.merchant.merchant_id
            item["_protocol"] = "serpapi"
        return items[:limit]
