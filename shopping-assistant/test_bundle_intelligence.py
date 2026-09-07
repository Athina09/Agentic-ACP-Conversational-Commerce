#!/usr/bin/env python3
"""
Unit tests for Bundle Intelligence. No live HTTP — `universal_search` is stubbed
with canned candidates per category.

Covered:
  * build_bundle decomposes via the template and reuses optimize_basket, and
    returns a feasible bundle when one exists (every category filled, total = sum)
  * an unaffordable category makes the bundle status="infeasible" with
    category_failed set — the category is named, never dropped
  * build_emergency_bundle ranks by delivery speed, not best_value: it picks the
    fastest in-stock option even when a cheaper/higher-rated one exists
  * an unknown bundle_type raises UnsupportedBundleType (no empty-bundle default)
  * add_delivery_summary attaches optimize_delivery output
"""

from __future__ import annotations

import unittest

import bundle_builder
from budget_models import Budget
from bundle_builder import (
    UnsupportedBundleType,
    add_delivery_summary,
    build_bundle,
    build_emergency_bundle,
)
from models import Product


def prod(pid: str, price: float, *, rating: float = 4.0, eta: str | None = "2 day",
         in_stock: bool = True, brand: str | None = None, seller: str = "TestMart") -> Product:
    return Product(
        id=pid,
        title=f"Item {pid}",
        price=price,
        currency="INR",
        rating=rating,
        in_stock=in_stock,
        delivery_eta=eta,
        seller=seller,
        brand=brand,
        # zero landed-cost add-ons so landed_cost(p) == p.price
        specs={"estimated_tax": 0, "estimated_shipping": 0, "applicable_discount": 0},
        source="test",
        source_type="ucp",
    )


class _StubSearch:
    """Swap in for discovery_service.universal_search — keyed by query text."""

    def __init__(self, mapping: dict[str, list[Product]]):
        self.mapping = mapping
        self.calls: list[str] = []

    async def __call__(self, query: str, limit: int = 10, merchants=None):
        self.calls.append(query)
        return list(self.mapping.get(query, []))[:limit]


class BundleIntelligenceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self._real_search = bundle_builder.universal_search

    def tearDown(self) -> None:
        bundle_builder.universal_search = self._real_search

    def _patch(self, mapping: dict[str, list[Product]]) -> _StubSearch:
        stub = _StubSearch(mapping)
        bundle_builder.universal_search = stub
        return stub

    # gaming template -> ["headset", "mouse", "keyboard", "chair"]
    def _gaming_candidates(self) -> dict[str, list[Product]]:
        return {
            "headset": [prod("hs_cheap", 1500), prod("hs_mid", 2500)],
            "mouse": [prod("ms_cheap", 800), prod("ms_mid", 1400)],
            "keyboard": [prod("kb_cheap", 1200), prod("kb_mid", 3000)],
            "chair": [prod("ch_cheap", 4000), prod("ch_premium", 12000)],
        }

    async def test_build_bundle_feasible_reuses_optimize_basket(self) -> None:
        stub = self._patch(self._gaming_candidates())
        budget = Budget(hard_limit=10000, mode="cheapest")

        bundle = await build_bundle("gaming", budget)

        self.assertEqual(bundle.status, "ok")
        self.assertIsNone(bundle.category_failed)
        self.assertEqual(set(bundle.items), {"headset", "mouse", "keyboard", "chair"})
        # cheapest per category: 1500 + 800 + 1200 + 4000
        self.assertEqual(bundle.total, 7500.0)
        self.assertEqual(bundle.items["headset"].id, "hs_cheap")
        # one discovery call per template category
        self.assertEqual(sorted(stub.calls), ["chair", "headset", "keyboard", "mouse"])

    async def test_build_bundle_no_budget_picks_best_value(self) -> None:
        self._patch(self._gaming_candidates())
        bundle = await build_bundle("gaming", budget=None)
        self.assertEqual(bundle.status, "ok")
        self.assertEqual(len(bundle.items), 4)
        self.assertGreater(bundle.total, 0)

    async def test_infeasible_names_the_failing_category(self) -> None:
        self._patch(self._gaming_candidates())
        # 1500 + 800 + 1200 = 3500 spent; only 200 left, cheapest chair is 4000.
        budget = Budget(hard_limit=3700, mode="cheapest")

        bundle = await build_bundle("gaming", budget)

        self.assertEqual(bundle.status, "infeasible")
        self.assertEqual(bundle.category_failed, "chair")
        self.assertNotIn("chair", bundle.items)          # not dropped silently — reported
        self.assertEqual(set(bundle.items), {"headset", "mouse", "keyboard"})

    async def test_empty_category_is_infeasible_not_fabricated(self) -> None:
        cands = self._gaming_candidates()
        cands["keyboard"] = []                            # discovery found nothing
        self._patch(cands)

        bundle = await build_bundle("gaming", budget=None)

        self.assertEqual(bundle.status, "infeasible")
        self.assertEqual(bundle.category_failed, "keyboard")

    async def test_emergency_bundle_prioritises_speed_over_value(self) -> None:
        # essentials list: cheap+highly-rated but SLOW vs pricier but FAST.
        self._patch(
            {
                "umbrella": [
                    prod("slow_best", 300, rating=4.9, eta="3 day"),
                    prod("fast_ok", 550, rating=4.0, eta="20 min"),
                ]
            }
        )
        bundle = await build_emergency_bundle("umbrella", Budget(hard_limit=1000))

        self.assertEqual(bundle.status, "ok")
        self.assertEqual(bundle.items["essentials_only"].id, "fast_ok")   # fastest, not cheapest
        self.assertEqual(bundle.total, 550.0)

    async def test_emergency_bundle_skips_out_of_stock_and_respects_hard_limit(self) -> None:
        self._patch(
            {
                "power bank": [
                    prod("oos_fast", 400, eta="10 min", in_stock=False),
                    prod("too_pricey", 5000, eta="15 min"),
                    prod("ok_fast", 900, eta="30 min"),
                ]
            }
        )
        bundle = await build_emergency_bundle("power bank", Budget(hard_limit=1000))
        self.assertEqual(bundle.items["essentials_only"].id, "ok_fast")

    async def test_emergency_shortens_a_known_template(self) -> None:
        self._patch(
            {
                "top": [prod("t1", 500, eta="1 day")],
                "bottom": [prod("b1", 700, eta="1 day")],
            }
        )
        bundle = await build_emergency_bundle("outfit")   # template outfit -> first 2 cats
        self.assertEqual(set(bundle.items), {"top", "bottom"})

    async def test_unknown_bundle_type_raises(self) -> None:
        self._patch({})
        with self.assertRaises(UnsupportedBundleType):
            await build_bundle("spaceship", Budget(hard_limit=1000))

    async def test_delivery_summary_attached(self) -> None:
        self._patch(
            {
                "headset": [prod("hs", 1500, eta="2 day", seller="Amazon")],
                "mouse": [prod("ms", 800, eta="1 day", seller="Flipkart")],
                "keyboard": [prod("kb", 1200, eta="3 day", seller="Amazon")],
                "chair": [prod("ch", 4000, eta="5 day", seller="Pepperfry")],
            }
        )
        bundle = add_delivery_summary(await build_bundle("gaming", budget=None))
        self.assertIsNotNone(bundle.delivery_summary)
        self.assertEqual(bundle.delivery_summary["merchant_count"], 3)
        self.assertEqual(bundle.delivery_summary["slowest"]["category"], "chair")
        self.assertIn("consolidat", bundle.delivery_summary["consolidation_hint"].lower())

    async def test_profile_bias_breaks_ties(self) -> None:
        from bundle_models import UserProfile

        self._patch(
            {
                "headset": [prod("generic", 2000, brand="NoName"), prod("liked", 2000, brand="HyperX")],
                "mouse": [prod("m", 800)],
                "keyboard": [prod("k", 1200)],
                "chair": [prod("c", 4000)],
            }
        )
        bundle = await build_bundle(
            "gaming", budget=None, profile=UserProfile(preferred_brands=["HyperX"])
        )
        self.assertEqual(bundle.items["headset"].id, "liked")


if __name__ == "__main__":
    unittest.main()
