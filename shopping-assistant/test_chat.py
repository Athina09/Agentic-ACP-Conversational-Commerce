#!/usr/bin/env python3
"""
Smoke test for /chat count + shortfall handling.

Start the API first:
  cd shopping-assistant
  python3 -m venv .venv && source .venv/bin/activate
  pip install -r requirements.txt
  cp .env.example .env   # then fill GEMINI_API_KEY and QUICK_COMMERCE_* 
  uvicorn main:app --reload --port 8001

Then:
  python test_chat.py
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request

from models import RawProduct
from ranking import rank_and_trim

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001"
SESSION = "test-session-1"

SAMPLES = [
    "top 10 bluetooth earphones under 2000",
    "show me 3 cheaper ones",
]


def post_chat(message: str) -> dict:
    payload = json.dumps({"session_id": SESSION, "message": message}).encode()
    req = urllib.request.Request(
        f"{BASE}/chat",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read().decode())


def test_rank_shortfall() -> None:
    raw = [
        RawProduct(
            id="1",
            title="In stock A",
            price=1999,
            currency="INR",
            rating=4.2,
            in_stock=True,
            image_url="",
            buy_url="https://example.com/a",
            source="quick_commerce",
        ),
        RawProduct(
            id="2",
            title="OOS should drop",
            price=500,
            currency="INR",
            rating=5.0,
            in_stock=False,
            image_url="",
            buy_url="https://example.com/b",
            source="quick_commerce",
        ),
        RawProduct(
            id="3",
            title="Cheaper higher rated",
            price=899,
            currency="INR",
            rating=4.8,
            in_stock=True,
            image_url="",
            buy_url="https://example.com/c",
            source="quick_commerce",
        ),
    ]
    ranked = rank_and_trim(raw, 10)
    assert len(ranked) == 2, "must not pad shortfalls"
    assert ranked[0].id == "3"
    assert ranked[1].id == "1"
    print("rank_and_trim shortfall OK: requested 10, found", len(ranked))


def main() -> None:
    test_rank_shortfall()
    try:
        with urllib.request.urlopen(f"{BASE}/health", timeout=5) as res:
            print("health:", res.read().decode())
    except urllib.error.URLError as exc:
        print("API not reachable at", BASE, exc)
        print("Start it with: uvicorn main:app --reload --port 8001")
        sys.exit(1)

    for message in SAMPLES:
        print("\n=== USER:", message)
        try:
            data = post_chat(message)
        except urllib.error.HTTPError as exc:
            print("HTTP", exc.code, exc.read().decode()[:500])
            continue
        print("reply:", data.get("reply"))
        products = data.get("products") or []
        print("found:", len(products))
        for i, product in enumerate(products, 1):
            print(
                f"  {i}. {product.get('title')} — {product.get('currency')} {product.get('price')} "
                f"rating={product.get('rating')} stock={product.get('in_stock')} src={product.get('source')}"
            )
        if products and len(products) < 10 and "top 10" in message:
            print("shortfall is explicit: requested 10, found", len(products), "(not padded)")


if __name__ == "__main__":
    main()
