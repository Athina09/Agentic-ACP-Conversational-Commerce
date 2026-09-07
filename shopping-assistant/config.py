"""App config. Credentials live in .env — never hardcode keys."""

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
# TODO: confirm base URL in the Quick Commerce docs. Default matches the public host used elsewhere in this repo.
QUICK_COMMERCE_API_URL = os.getenv(
    "QUICK_COMMERCE_API_URL", "https://api.quickcommerceapi.com"
).strip()
# Accept both QUICK_COMMERCE_API_KEY (this service) and QUICKCOMMERCE_API_KEY (Next.js .env.local).
QUICK_COMMERCE_API_KEY = (
    os.getenv("QUICK_COMMERCE_API_KEY", "").strip()
    or os.getenv("QUICKCOMMERCE_API_KEY", "").strip()
)
QUICK_COMMERCE_LAT = os.getenv("QUICK_COMMERCE_LAT", os.getenv("QUICKCOMMERCE_LAT", "12.90")).strip()
QUICK_COMMERCE_LON = os.getenv("QUICK_COMMERCE_LON", os.getenv("QUICKCOMMERCE_LON", "77.66")).strip()
QUICK_COMMERCE_PLATFORM = os.getenv("QUICK_COMMERCE_PLATFORM", "Amazon").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
SERPAPI_API_KEY = (
    os.getenv("SERPAPI_API_KEY", "").strip()
    or os.getenv("SEARCHAPI_API_KEY", "").strip()
    or os.getenv("GOOGLE_SERP_API_KEY", "").strip()
)

# ---------------------------------------------------------------------------
# Budget Intelligence — landed-cost estimate defaults.
#
# PLACEHOLDER ECONOMICS. These are crude fallbacks used only when a source
# adapter does NOT already return tax / shipping / discount fields.
# Replace with real per-merchant, per-category, destination-aware rules once
# merchant tax tables and carrier rate cards are available (see landed_cost.py).
# ---------------------------------------------------------------------------

# Default tax rate applied to base price when no tax is provided by the source.
BUDGET_DEFAULT_TAX_PERCENT = float(os.getenv("BUDGET_DEFAULT_TAX_PERCENT", "18"))

# Flat shipping tiers: "cutoff:fee" pairs, cheapest first. An order whose base
# price is <= cutoff pays that fee. Anything above the last cutoff pays
# BUDGET_SHIPPING_FALLBACK. Override via env, e.g. "500:0,2000:49,10000:99".
BUDGET_SHIPPING_FALLBACK = float(os.getenv("BUDGET_SHIPPING_FALLBACK", "149"))
BUDGET_CURRENCY = os.getenv("BUDGET_CURRENCY", "INR").strip() or "INR"


def _parse_shipping_tiers(raw: str) -> list[tuple[float, float]]:
    tiers: list[tuple[float, float]] = []
    for chunk in (raw or "").split(","):
        chunk = chunk.strip()
        if not chunk or ":" not in chunk:
            continue
        cutoff, _, fee = chunk.partition(":")
        try:
            tiers.append((float(cutoff), float(fee)))
        except ValueError:
            continue
    return sorted(tiers) or [(500.0, 0.0), (2000.0, 49.0), (10000.0, 99.0)]


BUDGET_SHIPPING_TIERS = _parse_shipping_tiers(
    os.getenv("BUDGET_SHIPPING_TIERS", "500:0,2000:49,10000:99")
)
