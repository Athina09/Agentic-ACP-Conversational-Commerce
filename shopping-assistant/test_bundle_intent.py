#!/usr/bin/env python3
"""
Tests for bundle-intent detection, the guided flow, and the /search endpoint.

Key case the fuzzy threshold must get right:
  "wedding shopping" -> "wedding"   (bundle)
  "wedding ring"     -> None        (single product — never hijacked)
"""

from __future__ import annotations

import unittest
from unittest.mock import patch

import bundle_builder
from bundle_intent import detect_bundle_intent
from guided_bundle import (
    answers_to_budget,
    answers_to_profile,
    build_bundle_from_answers,
    get_guided_questions,
)
from models import Product


def prod(pid: str, price: float, **kw) -> Product:
    return Product(
        id=pid, title=f"Item {pid}", price=price, rating=kw.get("rating", 4.0),
        brand=kw.get("brand"), delivery_eta=kw.get("eta", "2 day"), seller=kw.get("seller", "TestMart"),
        specs={"estimated_tax": 0, "estimated_shipping": 0, "applicable_discount": 0},
        source="test", source_type="ucp",
    )


class DetectBundleIntentTests(unittest.TestCase):
    def test_bundle_style_queries_match(self) -> None:
        for q, expected in {
            "wedding shopping": "wedding",
            "wedding set": "wedding",
            "going on a trip": "travel",
            "travel kit": "travel",
            "college essentials": "college",
            "new baby": "baby",
            "baby stuff": "baby",
            "gaming setup": "gaming",
            "grocery shopping": "grocery",
            "diwali gifts": "festival",
            "gaming": "gaming",
            "weddings": "wedding",
        }.items():
            self.assertEqual(detect_bundle_intent(q), expected, q)

    def test_single_item_queries_do_not_match(self) -> None:
        for q in [
            "wedding ring",
            "wedding gift",
            "gaming mouse",
            "gaming chair",
            "baby clothes",
            "travel adapter",
            "blue running shoes",
            "iphone 15",
            "chair",
            "",
        ]:
            self.assertIsNone(detect_bundle_intent(q), q)


class GuidedFlowTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self._real = bundle_builder.universal_search

    def tearDown(self) -> None:
        bundle_builder.universal_search = self._real

    def test_questions_are_short_and_typed(self) -> None:
        for bt in ["travel", "wedding", "gaming", "baby", "grocery"]:
            qs = get_guided_questions(bt)
            self.assertGreaterEqual(len(qs), 1)
            self.assertLessEqual(len(qs), 3)
            for q in qs:
                self.assertIn(q["type"], {"number", "text"})
                self.assertIn("key", q)
        self.assertEqual(get_guided_questions("spaceship"), [])

    def test_answers_map_to_budget(self) -> None:
        b = answers_to_budget({"budget": "8,000", "days": 5})
        self.assertIsNotNone(b)
        self.assertEqual(b.hard_limit, 8000.0)
        self.assertEqual(b.mode, "best_value")
        self.assertIsNone(answers_to_budget({"days": 5}))          # no budget -> no Budget
        self.assertIsNone(answers_to_budget({"budget": "lots"}))

    def test_answers_map_to_profile(self) -> None:
        p = answers_to_profile({"preferred_brands": "Nike, Adidas", "preferred_colors": "blue/black"})
        self.assertEqual(p.preferred_brands, ["Nike", "Adidas"])
        self.assertEqual(p.preferred_colors, ["blue", "black"])
        self.assertIsNone(answers_to_profile({"budget": 5000}))

    async def test_build_from_answers_reuses_build_bundle(self) -> None:
        async def fake_search(query, limit=10, merchants=None):
            base = {"headset": 1500, "mouse": 800, "keyboard": 1200, "chair": 4000}.get(query, 999)
            return [prod(f"{query}_a", base, brand="HyperX"), prod(f"{query}_b", base + 500)]

        bundle_builder.universal_search = fake_search
        bundle = await build_bundle_from_answers(
            "gaming", {"budget": "10000", "preferred_brands": "HyperX"}
        )
        self.assertEqual(bundle.status, "ok")
        self.assertEqual(set(bundle.items), {"headset", "mouse", "keyboard", "chair"})
        self.assertEqual(bundle.items["headset"].brand, "HyperX")   # profile bias applied

    async def test_build_from_answers_rejects_unknown_type(self) -> None:
        from bundle_builder import UnsupportedBundleType

        with self.assertRaises(UnsupportedBundleType):
            await build_bundle_from_answers("spaceship", {"budget": 5000})


class SearchEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        from fastapi.testclient import TestClient
        import main

        self.client = TestClient(main.app)

    async def test_bundle_query_returns_dismissible_suggestion_with_original(self) -> None:
        async def fake_grouped(q, n=10):
            return []

        async def fake_search(query, limit=10, merchants=None):
            return [prod(f"{query}1", 500)]

        with patch("bundle_builder.universal_search", fake_search):
            r = self.client.post("/search", json={"query": "wedding shopping"})
        body = r.json()
        self.assertEqual(r.status_code, 200)
        self.assertEqual(body["type"], "bundle_suggestion")
        self.assertEqual(body["bundle_type"], "wedding")
        self.assertEqual(body["original_query"], "wedding shopping")   # never dropped
        self.assertIn("preview", body)
        self.assertIn("wedding", body["message"].lower())

    async def test_plain_query_returns_product_list_not_bundle(self) -> None:
        async def fake_grouped(q, n=12):
            from models import ProductGroup

            return [ProductGroup(group_id="g1", product_name=q, offers=[prod("p1", 1200)])]

        with patch("main.universal_search_grouped", fake_grouped):
            r = self.client.post("/search", json={"query": "wedding ring"})
        body = r.json()
        self.assertEqual(body["type"], "product_list")
        self.assertEqual(body["original_query"], "wedding ring")
        self.assertTrue(isinstance(body["results"], list))


if __name__ == "__main__":
    unittest.main()
