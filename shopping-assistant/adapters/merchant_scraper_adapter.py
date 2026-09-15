"""
Merchant-scraper adapter — calls the local Playwright/JSON-LD scraper service
(services/merchant-scraper/app.py) that extracts Schema.org Product data
straight from a merchant's search-result page.

Not registered in merchants.json by default: that service's SOURCES dict
ships empty, so its /search endpoint 503s for every category until real,
verified merchant search URLs are added there (see the service's own
docstring). Add an entry here only once a category has working sources —
a failing merchant here does not fail the rest of universal_search, but
there is no point paying the Playwright roundtrip for a guaranteed 503.

Config-driven, one merchants.json entry per scraper category:
  merchant_id must be "merchant_scraper_<category>", one of:
    merchant_scraper_furniture | merchant_scraper_mens_clothing |
    merchant_scraper_womens_clothing | merchant_scraper_sarees |
    merchant_scraper_electronics | merchant_scraper_shoes
  endpoint_url is the scraper service's base URL, e.g. http://localhost:8002
  api_key_env is unused (the service has no auth).

Live sources today (see app.py's SOURCES): mens_clothing (Bonkers Corner),
shoes (Neeman's). furniture, womens_clothing, sarees and electronics still
have no verified source. The well-known sites in those categories (Myntra,
Ajio, Pepperfry, Croma, Kalki Fashion, Samyakk, etc.) were checked live and
rejected: bot-blocked or no embedded JSON-LD. Noise (electronics) was also
tried and dropped — its Product JSON-LD loads too late, racing this
service's fixed wait and returning zero products more often than not.
"""

from __future__ import annotations

import logging

from merchant_registry import Merchant

from adapters._http import extract_list, http_json

logger = logging.getLogger(__name__)

_PREFIX = "merchant_scraper_"
# Playwright navigation + JSON-LD extraction across up to 5 merchants per
# category is slow; give it real headroom instead of the 5s adapter default.
_TIMEOUT_S = 45.0


class MerchantScraperAdapter:
    # Overrides discovery_service's shared 5s ADAPTER_TIMEOUT_S — see module docstring.
    timeout_s = _TIMEOUT_S

    def __init__(self, merchant: Merchant) -> None:
        self.merchant = merchant

    async def search(self, query: str, limit: int) -> list[dict]:
        base = self.merchant.endpoint_url.strip().rstrip("/")
        if not base:
            logger.warning(
                "merchant_scraper adapter %s has no endpoint_url — skipped", self.merchant.merchant_id
            )
            return []

        category = (
            self.merchant.merchant_id[len(_PREFIX):]
            if self.merchant.merchant_id.startswith(_PREFIX)
            else ""
        )
        if not category:
            logger.warning(
                "merchant_scraper merchant_id %r must be '%s<category>' — skipped",
                self.merchant.merchant_id,
                _PREFIX,
            )
            return []

        params = {"category": category, "query": query, "limit": max(1, min(limit, 50))}
        payload = await http_json("GET", f"{base}/search", params=params, timeout=_TIMEOUT_S)
        if payload is None:
            return []

        errors = payload.get("source_errors") if isinstance(payload, dict) else None
        if errors:
            logger.warning(
                "merchant_scraper %s reported source errors: %s", self.merchant.merchant_id, errors
            )

        out: list[dict] = []
        for item in extract_list(payload, "products")[:limit]:
            row = dict(item)
            row["_merchant_id"] = self.merchant.merchant_id
            row["_protocol"] = "merchant_scraper"
            row["category"] = category
            # normalize.py's generic branch reads "seller", not "source"; keep the
            # real merchant name (app.py's `source["name"]`) instead of falling
            # back to our own registry id.
            row["seller"] = row.pop("source", None) or self.merchant.merchant_id
            # app.py already drops in_stock=False products before returning; a
            # None here means "unknown", not "out of stock" — let normalize.py's
            # default (in_stock=True when the key is absent) apply instead of
            # bool(None) miscoding it as unavailable.
            if row.get("in_stock") is None:
                row.pop("in_stock", None)
            out.append(row)
        return out
