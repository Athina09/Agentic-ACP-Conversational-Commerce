#!/usr/bin/env python3
"""Unit tests for universal discovery: normalize, group, compare. No live HTTP."""

from __future__ import annotations

import unittest

from discovery_service import (
    deduplicate_and_group,
    find_cheaper,
    find_faster,
    find_similar,
    find_similar_products,
    remember_groups,
    lookup_group,
)
from models import Product
from normalize import normalize


def offer(**kwargs) -> Product:
    defaults = dict(
        id="p",
        title="Sony WH-1000XM5 Wireless Headphones",
        price=24990,
        currency="INR",
        rating=4.5,
        in_stock=True,
        image_url="",
        buy_url="",
        delivery_eta="2 days",
        seller="Amazon",
        specs={"brand": "sony", "category": "electronics"},
        source="test",
        source_type="ucp",
        brand="sony",
        category="electronics",
    )
    defaults.update(kwargs)
    return Product(**defaults)


class NormalizeTests(unittest.TestCase):
    def test_serpapi_mapping_leaves_eta_and_stock_none(self):
        product = normalize(
            {
                "title": "Sony WH-1000XM5",
                "extracted_price": 22990,
                "source": "Flipkart",
                "rating": 4.4,
                "link": "https://example.com/buy",
                "thumbnail": "https://example.com/img.jpg",
            },
            "serpapi",
            "serpapi_google_shopping",
        )
        self.assertIsNotNone(product)
        assert product is not None
        self.assertEqual(product.title, "Sony WH-1000XM5")
        self.assertEqual(product.price, 22990)
        self.assertEqual(product.seller, "Flipkart")
        self.assertEqual(product.buy_url, "https://example.com/buy")
        self.assertEqual(product.image_url, "https://example.com/img.jpg")
        self.assertEqual(product.source_type, "serpapi")
        self.assertIsNone(product.delivery_eta)
        self.assertIsNone(product.in_stock)

    def test_ucp_price_paise_to_rupees(self):
        product = normalize(
            {
                "id": "p-1",
                "title": "TrailGrip Hiking Shoes",
                "price": {"amount": 329900, "currency": "INR"},
                "merchant": "ACP Mart",
                "available": True,
                "rating": 4.2,
            },
            "ucp",
            "local_ucp",
        )
        self.assertIsNotNone(product)
        assert product is not None
        self.assertEqual(product.price, 3299)
        self.assertEqual(product.source_type, "ucp")
        self.assertEqual(product.seller, "ACP Mart")


class GroupingTests(unittest.TestCase):
    def setUp(self) -> None:
        self.products = [
            offer(id="ucp-1", title="Sony WH-1000XM5 Wireless Headphones", seller="UCP Shop", source_type="ucp", price=24990),
            offer(
                id="serp-1",
                title="SONY WH 1000XM5 Wireless Headphone",
                seller="Flipkart",
                source_type="serpapi",
                price=22990,
                delivery_eta=None,
            ),
            offer(
                id="qc-1",
                title="Sony WH-1000XM5 Noise Cancelling Headphones",
                seller="Amazon",
                source_type="quick_commerce",
                price=23990,
                delivery_eta="45 min",
            ),
            offer(
                id="acp-1",
                title="boAt Airdopes 131 Bluetooth Earbuds",
                seller="ACP Mart",
                source_type="acp",
                price=899,
                specs={"brand": "boat", "category": "electronics"},
                brand="boat",
                category="electronics",
            ),
        ]

    def test_near_duplicate_titles_cluster_across_sources(self):
        groups = deduplicate_and_group(self.products)
        sony = next(g for g in groups if "sony" in g.product_name.lower() or any("sony" in o.title.lower() for o in g.offers))
        sources = {offer.source_type for offer in sony.offers}
        self.assertGreaterEqual(len(sony.offers), 2)
        self.assertTrue({"ucp", "serpapi"} <= sources or {"ucp", "quick_commerce"} <= sources)
        boat = next(g for g in groups if any("airdopes" in o.title.lower() for o in g.offers))
        self.assertEqual(len(boat.offers), 1)

    def test_cheaper_sorts_by_price(self):
        groups = deduplicate_and_group(self.products)
        sony = max(groups, key=lambda g: len(g.offers))
        cheap = find_cheaper(sony)
        prices = [row.price for row in cheap]
        self.assertEqual(prices, sorted(prices))

    def test_faster_puts_null_eta_last(self):
        group = deduplicate_and_group(
            [
                offer(id="a", delivery_eta=None, price=10),
                offer(id="b", delivery_eta="10 min", price=12),
                offer(id="c", delivery_eta="2 days", price=11),
            ]
        )[0]
        fast = find_faster(group)
        self.assertEqual(fast[0].id, "b")
        self.assertEqual(fast[1].id, "c")
        self.assertIsNone(fast[-1].delivery_eta)

    def test_similar_excludes_same_group_and_stays_in_price_band(self):
        groups = deduplicate_and_group(self.products)
        sony = max(groups, key=lambda g: len(g.offers))
        similar = find_similar_products(sony, self.products)
        sony_ids = {o.id for o in sony.offers}
        self.assertTrue(all(item.id not in sony_ids for item in similar))
        extra = offer(
            id="near",
            title="Sony WH-CH720N Headphones",
            price=22000,
            specs={"brand": "sony", "category": "electronics"},
        )
        found = find_similar(sony.offers[0], self.products + [extra], exclude_ids=sony_ids)
        self.assertTrue(any(item.id == "near" for item in found))

    def test_session_group_lookup(self):
        groups = deduplicate_and_group(self.products)
        remember_groups("sess-1", groups)
        loaded = lookup_group("sess-1", groups[0].group_id)
        self.assertIsNotNone(loaded)
        self.assertEqual(loaded.group_id, groups[0].group_id)


if __name__ == "__main__":
    unittest.main()
