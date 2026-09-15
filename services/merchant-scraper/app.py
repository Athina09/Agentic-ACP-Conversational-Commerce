"""Category search over merchant sites, via each page's embedded JSON-LD Product data.

Not 25 tested merchant scrapers — site-specific setup is still required: add
verified merchant search URLs to SOURCES below. This extracts Schema.org
Product data already embedded in the page; it does not implement per-site
scraping adapters for merchants that don't emit JSON-LD.

Run: uvicorn app:app --reload --port 8002
"""
import asyncio
import hashlib
import json
from contextlib import asynccontextmanager
from decimal import Decimal, InvalidOperation
from typing import Literal
from urllib.parse import quote_plus, urljoin, urlparse

from cachetools import TTLCache
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import RedirectResponse
from playwright.async_api import async_playwright

Category = Literal[
    "furniture",
    "mens_clothing",
    "womens_clothing",
    "sarees",
    "electronics",
    "shoes",
]

# Add up to five verified merchant configurations per category.
# A merchant can be reused across multiple categories.
#
# Configuration shape:
# {
#     "name": "Merchant name",
#     "host": "www.merchant.example",
#     "search_url": "https://www.merchant.example/search?q={query}",
# }
#
# Use category-specific search URLs where the merchant supports them.
#
# The big national platforms (Myntra, Ajio, Amazon, Flipkart, Croma,
# Pepperfry, ...) were checked and rejected: their search-result pages
# either block headless browsers (403s / anti-bot resets) or render
# products via internal APIs with no embedded Schema.org data at all.
# The entries below are small D2C brands verified live (real Playwright
# navigation + JSON-LD Product parse, INR offers, working buy_url) —
# but each is a fixed category/collection page, not a real text search:
# {query} has no placeholder in these URLs, so results are that brand's
# whole catalog for the category, filtered only by max_price/in_stock
# downstream, not by query relevance.
SOURCES = {
    "furniture": [],
    "mens_clothing": [
        {
            "name": "Bonkers Corner",
            "host": "www.bonkerscorner.com",
            "search_url": "https://www.bonkerscorner.com/collections/men",
        },
    ],
    "womens_clothing": [],
    "sarees": [],
    # Noise (gonoise.com) was tried and dropped: its Product JSON-LD is
    # lazy-injected after the page's first script tag attaches, so it races
    # scrape_source's wait_for("attached") — intermittently returns zero
    # products even though the site itself is reachable and unblocked.
    "electronics": [],
    "shoes": [
        {
            "name": "Neeman's",
            "host": "neemans.com",
            "search_url": "https://neemans.com/collections/all",
        },
    ],
}

# Local development caches; use shared storage for multiple workers.
search_cache = TTLCache(maxsize=500, ttl=1800)
product_cache = TTLCache(maxsize=10000, ttl=3600)
merchant_locks = {}
browser_slots = asyncio.Semaphore(3)


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        app.state.browser = browser
        try:
            yield
        finally:
            await browser.close()


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health():
    return {"ok": True}


def walk_json(value):
    """Find nested objects, including products inside ItemList/@graph."""
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from walk_json(child)
    elif isinstance(value, list):
        for child in value:
            yield from walk_json(child)


def merchant_url(value, base_url, allowed_host):
    """Only accept HTTPS links on the configured merchant host."""
    if not isinstance(value, str) or not value.strip():
        return None

    url = urljoin(base_url, value)
    parsed = urlparse(url)

    if (
        parsed.scheme != "https"
        or parsed.hostname != allowed_host
        or parsed.username
        or parsed.password
        or parsed.port not in (None, 443)
    ):
        return None

    return url


def normalize_product(raw, source, page_url):
    types = raw.get("@type", [])
    if isinstance(types, str):
        types = [types]
    if "Product" not in types:
        return None

    offers = raw.get("offers", [])
    if isinstance(offers, dict):
        offers = [offers]
    if not isinstance(offers, list):
        return None

    # Require an explicit offer price. Aggregate "lowPrice" may represent
    # a different variant and should not be treated as an exact price.
    for offer in offers:
        if not isinstance(offer, dict):
            continue
        if offer.get("priceCurrency") != "INR":
            continue

        try:
            price = Decimal(str(offer["price"]))
            if not price.is_finite() or price < 0:
                continue
        except (KeyError, InvalidOperation, ValueError):
            continue

        buy_url = merchant_url(
            offer.get("url") or raw.get("url"),
            page_url,
            source["host"],
        )
        title = raw.get("name")
        if not buy_url or not isinstance(title, str) or not title.strip():
            continue

        image = raw.get("image")
        if isinstance(image, list):
            image = image[0] if image else None
        if isinstance(image, dict):
            image = image.get("url")
        if not isinstance(image, str):
            image = None
        elif urlparse(urljoin(page_url, image)).scheme in ("http", "https"):
            image = urljoin(page_url, image)
        else:
            image = None

        availability = str(offer.get("availability", ""))
        availability = availability.rstrip("/").rsplit("/", 1)[-1]
        in_stock = {
            "InStock": True,
            "OutOfStock": False,
            "SoldOut": False,
        }.get(availability)  # None means unknown.

        return {
            "id": hashlib.sha256(buy_url.encode()).hexdigest()[:24],
            "title": title.strip(),
            "price": str(price),
            "currency": "INR",
            "image_url": image,
            "buy_url": buy_url,
            "in_stock": in_stock,
            "source": source["name"],
        }

    return None


async def scrape_source(source, query):
    cache_key = (
        source["host"],
        source["search_url"],
        query.strip().casefold(),
    )
    lock = merchant_locks.setdefault(source["host"], asyncio.Lock())

    async with lock:
        cached = search_cache.get(cache_key)
        if cached is not None:
            return cached

        search_url = source["search_url"].format(query=quote_plus(query))
        if not merchant_url(search_url, search_url, source["host"]):
            raise ValueError("Invalid merchant search URL configuration")

        async with browser_slots:
            context = await app.state.browser.new_context()
            try:
                page = await context.new_page()
                response = await page.goto(
                    search_url,
                    wait_until="domcontentloaded",
                    timeout=30000,
                )
                if response is None or response.status >= 400:
                    raise RuntimeError("Merchant search page unavailable")

                if not merchant_url(page.url, search_url, source["host"]):
                    raise RuntimeError("Unexpected merchant redirect")

                scripts = page.locator('script[type="application/ld+json"]')
                await scripts.first.wait_for(state="attached", timeout=10000)

                products = {}
                for text in await scripts.all_text_contents():
                    try:
                        data = json.loads(text)
                    except json.JSONDecodeError:
                        continue

                    for raw in walk_json(data):
                        product = normalize_product(raw, source, page.url)
                        if product:
                            products[product["id"]] = product

                if not products:
                    raise RuntimeError(
                        "No usable product data; custom site adapter required"
                    )

                result = list(products.values())
                search_cache[cache_key] = result
                return result
            finally:
                await context.close()
                # Fixed spacing between requests to the same merchant.
                await asyncio.sleep(2)


@app.get("/search")
async def search_domain(
    category: Category,
    query: str = Query(min_length=1, max_length=200),
    max_price: Decimal | None = Query(default=None, ge=0),
    limit: int = Query(default=20, ge=1, le=50),
):
    query = query.strip()
    if not query:
        raise HTTPException(422, "Query must not be blank")

    sources = SOURCES[category]
    if not sources:
        raise HTTPException(
            503, f"Configure merchant sources for {category} first"
        )

    results = await asyncio.gather(
        *(scrape_source(source, query) for source in sources),
        return_exceptions=True,
    )

    merged = {}
    errors = []

    for source, result in zip(sources, results):
        if isinstance(result, Exception):
            errors.append({
                "source": source["name"],
                "error": "Search failed or needs a custom adapter",
            })
            continue

        for product in result:
            if product["in_stock"] is False:
                continue
            if max_price is not None:
                if Decimal(product["price"]) > max_price:
                    continue
            merged[product["id"]] = product

    products = sorted(
        merged.values(),
        key=lambda product: Decimal(product["price"]),
    )[:limit]

    for product in products:
        product_cache[product["id"]] = product

    return {
        "category": category,
        "query": query,
        "count": len(products),
        "products": products,
        "source_errors": errors,
    }


@app.get("/checkout/{product_id}")
async def redirect_checkout(product_id: str):
    product = product_cache.get(product_id)
    if product is None:
        raise HTTPException(404, "Product expired; search again")

    return RedirectResponse(product["buy_url"], status_code=303)
