# Merchant Scraper

Category search over merchant sites, extracted from each search-result page's
embedded JSON-LD `Product` data (Schema.org). Used as an extra discovery
source for `shopping-assistant`'s guided/chat search, alongside the existing
Quick Commerce and SerpApi (Google Shopping) sources.

**Not 25 tested merchant scrapers.** This only extracts JSON-LD that a page
already embeds; it is not a per-site scraping adapter for merchants that
don't emit it. Categories with no verified source still 503 on `/search`.

Verified live: `mens_clothing` (Bonkers Corner), `shoes` (Neeman's) — each
is a small D2C brand's fixed category page, not a real text search
(results are that brand's whole category catalog, filtered only by
`max_price`/stock downstream, not by query relevance).

`furniture`, `womens_clothing`, `sarees` and `electronics` are still empty.
The well-known sites in those categories (Myntra, Ajio, Pepperfry, Croma,
Kalki Fashion, Samyakk, IKEA India, Wooden Street, Urban Ladder, Koskii,
Libas, ...) were checked live and rejected — search pages either block
headless browsers (403s / connection resets) or render products via
internal APIs with no embedded Schema.org data. Noise (electronics) *does*
embed Product JSON-LD but lazy-loads it after this service's fixed
`wait_for("attached")` check already passes, so it intermittently returns
zero products — fix the wait strategy before re-adding a source like that.

## 1. Install

```bash
cd services/merchant-scraper
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/playwright install chromium
```

## 2. Configure sources

Edit `SOURCES` in `app.py` — up to five verified merchants per category:

```python
SOURCES = {
    "sarees": [
        {
            "name": "Merchant name",
            "host": "www.merchant.example",
            "search_url": "https://www.merchant.example/search?q={query}",
        },
    ],
    ...
}
```

## 3. Run

```bash
.venv/bin/uvicorn app:app --reload --port 8002
```

```bash
curl "http://127.0.0.1:8002/search?category=sarees&query=silk&max_price=3000"
```

## 4. Register with shopping-assistant (optional)

Once a category has verified sources, add it to
`shopping-assistant/merchants.json` so `discovery_service.py` fans out to it
alongside Quick Commerce / SerpApi — see
`shopping-assistant/adapters/merchant_scraper_adapter.py` for the exact
config shape (`merchant_id` must be `merchant_scraper_<category>`,
`endpoint_url` is this service's base URL). Skip categories with no verified
sources — the endpoint 503s for those and only adds a slow, guaranteed-empty
round trip to every search.

## 5. Direct-frontend checkout (standalone use)

If used directly (not through shopping-assistant), `GET /checkout/{product_id}`
303-redirects to the merchant's product page for a link like:

```jsx
<a href={`/checkout/${product.id}`} target="_blank" rel="noopener noreferrer">
  Buy on {product.source}
</a>
```

Through shopping-assistant this isn't used — products get normalized and
follow the existing checkout flow instead.
