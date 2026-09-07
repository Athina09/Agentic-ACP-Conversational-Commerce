#!/usr/bin/env python3
"""Unit tests for the Budget Intelligence module. No live HTTP, mock products only."""

from __future__ import annotations

import unittest

import config
from budget_engine import (
    apply_mode,
    basket_overage,
    basket_result_payload,
    filter_by_budget,
    get_budget_optimized_products,
    optimize_basket,
    suggest_tradeoffs,
)
from budget_models import Budget
from landed_cost import landed_cost
from models import Product
from spend_tracker import SpendTracker


def prod(pid: str, price: float, rating: float | None = 4.0, **specs) -> Product:
    """Mock product. By default carries zero tax/shipping so landed_cost == price."""
    base_specs = {"estimated_tax": 0, "estimated_shipping": 0, "applicable_discount": 0}
    base_specs.update(specs)
    return Product(
        id=pid,
        title=f"Item {pid}",
        price=price,
        currency="INR",
        rating=rating,
        in_stock=True,
        seller="TestMart",
        specs=base_specs,
        source="test",
        source_type="ucp",
    )


class LandedCostTests(unittest.TestCase):
    def test_uses_adapter_provided_fields(self):
        p = prod("a", 1000, estimated_tax=125, estimated_shipping=40, applicable_discount=100)
        # 1000 + 125 + 40 - 100
        self.assertEqual(landed_cost(p), 1065.0)

    def test_falls_back_to_configured_estimates(self):
        # No tax/shipping/discount anywhere -> use config placeholders.
        p = Product(id="b", title="Bare", price=1000, source="test", source_type="acp")
        expected_tax = round(1000 * config.BUDGET_DEFAULT_TAX_PERCENT / 100.0, 2)
        expected_ship = next(fee for cutoff, fee in config.BUDGET_SHIPPING_TIERS if 1000 <= cutoff)
        self.assertEqual(landed_cost(p), round(1000 + expected_tax + expected_ship, 2))

    def test_tax_rate_field_is_honoured(self):
        p = Product(
            id="c", title="Rate", price=2000, source="test", source_type="acp",
            specs={"tax_percent": 5, "estimated_shipping": 0},
        )
        self.assertEqual(landed_cost(p), 2100.0)

    def test_zero_price_is_zero(self):
        self.assertEqual(landed_cost(prod("z", 0)), 0.0)


class SingleItemTests(unittest.TestCase):
    def setUp(self):
        self.items = [
            prod("cheap", 800, rating=3.8),
            prod("mid", 1500, rating=4.6),
            prod("dear", 5000, rating=4.9),
        ]

    def test_filter_by_budget_drops_over_hard_limit(self):
        kept = filter_by_budget(self.items, Budget(hard_limit=2000))
        self.assertEqual({p.id for p in kept}, {"cheap", "mid"})

    def test_filter_by_budget_no_limit_keeps_all(self):
        self.assertEqual(len(filter_by_budget(self.items, Budget())), 3)

    def test_apply_mode_cheapest(self):
        order = [p.id for p in apply_mode(self.items, "cheapest")]
        self.assertEqual(order, ["cheap", "mid", "dear"])

    def test_apply_mode_premium_is_rating_desc(self):
        order = [p.id for p in apply_mode(self.items, "premium")]
        self.assertEqual(order, ["dear", "mid", "cheap"])

    def test_apply_mode_best_value_is_rating_over_cost(self):
        order = [p.id for p in apply_mode(self.items, "best_value")]
        # 3.8/800=0.00475  vs 4.6/1500=0.00307  vs 4.9/5000=0.00098
        self.assertEqual(order, ["cheap", "mid", "dear"])

    def test_get_budget_optimized_products_filters_then_sorts(self):
        budget = Budget(hard_limit=2000, mode="premium")
        result = [p.id for p in get_budget_optimized_products(self.items, budget)]
        self.assertEqual(result, ["mid", "cheap"])  # 'dear' filtered out, rest by rating


class BasketTests(unittest.TestCase):
    def setUp(self):
        self.categories = {
            "shoes": [prod("shoe_lo", 2000, rating=4.0), prod("shoe_hi", 4000, rating=4.8)],
            "bag": [prod("bag_lo", 1500, rating=4.2), prod("bag_hi", 3000, rating=4.9)],
            "bottle": [prod("bot_lo", 500, rating=3.9), prod("bot_hi", 900, rating=4.7)],
        }

    def test_feasible_basket_picks_a_combination_within_limit(self):
        budget = Budget(hard_limit=4200, mode="cheapest")
        result = optimize_basket(self.categories, budget)
        self.assertEqual(result["status"], "ok")
        self.assertEqual(
            {c: p.id for c, p in result["basket"].items()},
            {"shoes": "shoe_lo", "bag": "bag_lo", "bottle": "bot_lo"},
        )
        self.assertEqual(result["total_cost"], 4000.0)
        self.assertEqual(result["remaining"], 200.0)
        self.assertLessEqual(result["total_cost"], budget.hard_limit)  # hard constraint

    def test_infeasible_basket_names_the_failing_category(self):
        budget = Budget(hard_limit=2500, mode="cheapest")
        result = optimize_basket(self.categories, budget)
        self.assertEqual(result["status"], "infeasible")
        self.assertEqual(result["category_failed"], "bag")
        self.assertEqual(result["basket"]["shoes"].id, "shoe_lo")  # what it did place
        self.assertNotIn("bag", result["basket"])

    def test_basket_never_exceeds_hard_limit_across_many_limits(self):
        for limit in range(3000, 9000, 250):
            budget = Budget(hard_limit=limit, mode="premium")
            result = optimize_basket(self.categories, budget)
            if result["status"] == "ok":
                self.assertLessEqual(result["total_cost"], limit)

    def test_empty_candidate_list_is_infeasible(self):
        cats = {"shoes": [prod("s", 100)], "socks": []}
        result = optimize_basket(cats, Budget(hard_limit=10_000))
        self.assertEqual(result["status"], "infeasible")
        self.assertEqual(result["category_failed"], "socks")


class TradeoffTests(unittest.TestCase):
    def setUp(self):
        self.categories = {
            "shoes": [prod("shoe_lo", 2000, rating=4.0), prod("shoe_hi", 4000, rating=4.8)],
            "bag": [prod("bag_lo", 1500, rating=4.2), prod("bag_hi", 3000, rating=4.9)],
        }
        self.budget = Budget(hard_limit=5500, mode="premium")

    def test_tradeoffs_bring_basket_under_hard_limit(self):
        picks, over_by = basket_overage(self.categories, self.budget)
        unconstrained_total = sum(landed_cost(p) for p in picks.values())
        self.assertEqual(unconstrained_total, 7000.0)
        self.assertEqual(over_by, 1500.0)

        swaps = suggest_tradeoffs(picks, over_by, self.categories)
        self.assertTrue(swaps, "expected at least one closing swap")
        for swap in swaps:
            self.assertGreaterEqual(swap["saves"], over_by)
            new_total = unconstrained_total - swap["saves"]
            self.assertLessEqual(new_total, self.budget.hard_limit)
            # 'saves' is derived from landed_cost, not raw price
            self.assertEqual(
                swap["saves"],
                round(landed_cost(swap["from"]) - landed_cost(swap["to"]), 2),
            )

    def test_infeasible_payload_carries_tradeoffs(self):
        result = optimize_basket(self.categories, self.budget)
        payload = basket_result_payload(result, self.budget, self.categories)
        if payload["status"] == "infeasible":
            self.assertIn("tradeoffs", payload)
            self.assertGreater(payload["over_by"], 0)
            for swap in payload["tradeoffs"]:
                self.assertIn("landed_cost", swap["from"])
                self.assertIn("landed_cost", swap["to"])


class SpendTrackerTests(unittest.TestCase):
    def test_remaining_accounts_for_committed_and_pending(self):
        tracker = SpendTracker(committed=1000, pending=500)
        self.assertEqual(tracker.remaining(Budget(hard_limit=4000)), 2500.0)
        self.assertIsNone(tracker.remaining(Budget()))

    def test_cart_event_transitions(self):
        tracker = SpendTracker()
        tracker.add_to_pending(1200)
        self.assertEqual(tracker.pending, 1200.0)
        tracker.remove_from_pending(200)
        self.assertEqual(tracker.pending, 1000.0)
        tracker.move_pending_to_committed(1000)
        self.assertEqual(tracker.pending, 0.0)
        self.assertEqual(tracker.committed, 1000.0)

    def test_cannot_commit_more_than_pending_or_go_negative(self):
        tracker = SpendTracker(pending=300)
        tracker.move_pending_to_committed(10_000)
        self.assertEqual(tracker.committed, 300.0)
        self.assertEqual(tracker.pending, 0.0)
        tracker.remove_from_pending(500)
        self.assertEqual(tracker.pending, 0.0)


if __name__ == "__main__":
    unittest.main()
