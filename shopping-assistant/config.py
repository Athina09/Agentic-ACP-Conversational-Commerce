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
