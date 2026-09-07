#!/usr/bin/env python3
"""
Unit tests for the Spend Dashboard module. No live HTTP, no real Razorpay —
mock transactions written straight to a throwaway SQLite file.

Covered:
  * category / merchant / trend / recent aggregations group and sum correctly
  * period windows ("week" | "month" | "all") include / exclude the right rows
  * get_balance_comparison flags over_budget and computes over_by
  * a budget with no hard_limit returns exactly {"has_budget": False}
  * a repeated webhook (same payment_id) never double-counts — one row, one
    committed bump
"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

import budget_models
import spend_tracker
import transaction_store
from budget_models import Budget, set_budget
from models import Product
from razorpay_webhook import record_transaction
from spend_analytics import (
    get_balance_comparison,
    get_spend_by_category,
    get_spend_by_merchant,
    get_spend_trend,
    get_recent_transactions,
    spend_dashboard,
)
from transaction_models import Transaction
from transaction_store import query_transactions, upsert_transaction

USER = "user_test"


def _txn(pid: str, amount: float, category: str, merchant: str, days_ago: float) -> Transaction:
    return Transaction(
        id=pid,
        user_id=USER,
        amount=amount,
        category=category,
        merchant=merchant,
        timestamp=datetime.now(timezone.utc) - timedelta(days=days_ago),
        order_id=f"order_{pid}",
    )


class SpendAnalyticsTests(unittest.TestCase):
    def setUp(self) -> None:
        # Fresh DB file per test.
        fd, self._db_path = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        transaction_store._reset_for_tests(self._db_path)
        # Fresh in-process budget / spend state per test.
        budget_models.SESSION_BUDGETS.clear()
        spend_tracker.SESSION_SPEND.clear()

    def tearDown(self) -> None:
        transaction_store._reset_for_tests(":memory:")
        try:
            os.unlink(self._db_path)
        except OSError:
            pass

    # --- aggregations ----------------------------------------------------

    def _seed(self) -> None:
        for t in [
            _txn("pay_1", 1200.0, "groceries", "BigBasket", 1),
            _txn("pay_2", 800.0, "groceries", "Zepto", 2),
            _txn("pay_3", 2500.0, "electronics", "Croma", 3),
            _txn("pay_4", 400.0, "personal_care", "Nykaa", 10),   # inside month, outside week
            _txn("pay_5", 5000.0, "electronics", "Croma", 45),    # outside month
        ]:
            self.assertTrue(upsert_transaction(t))

    def test_category_totals_month(self) -> None:
        self._seed()
        by_cat = get_spend_by_category(USER, "month")
        self.assertEqual(by_cat["groceries"], 2000.0)
        self.assertEqual(by_cat["electronics"], 2500.0)   # 45-day row excluded
        self.assertEqual(by_cat["personal_care"], 400.0)
        # sorted descending by spend
        self.assertEqual(list(by_cat), ["electronics", "groceries", "personal_care"])

    def test_category_totals_week_excludes_older(self) -> None:
        self._seed()
        by_cat = get_spend_by_category(USER, "week")
        self.assertEqual(by_cat, {"electronics": 2500.0, "groceries": 2000.0})
        self.assertNotIn("personal_care", by_cat)   # 10 days ago

    def test_category_totals_all_time(self) -> None:
        self._seed()
        by_cat = get_spend_by_category(USER, "all")
        self.assertEqual(by_cat["electronics"], 7500.0)   # both Croma rows

    def test_merchant_totals(self) -> None:
        self._seed()
        by_merch = get_spend_by_merchant(USER, "month")
        self.assertEqual(by_merch["Croma"], 2500.0)
        self.assertEqual(by_merch["BigBasket"], 1200.0)
        self.assertEqual(by_merch["Zepto"], 800.0)
        self.assertEqual(list(by_merch)[0], "Croma")   # highest first

    def test_trend_groups_by_day_and_fills_gaps(self) -> None:
        self._seed()
        trend = get_spend_trend(USER, "month")
        # every day in the 30-day window is present, ascending, no dupes
        self.assertEqual(len(trend), len({row["date"] for row in trend}))
        self.assertEqual([r["date"] for r in trend], sorted(r["date"] for r in trend))
        self.assertGreaterEqual(len(trend), 28)
        self.assertEqual(round(sum(r["total"] for r in trend), 2), 4900.0)  # 1200+800+2500+400

    def test_recent_transactions_newest_first(self) -> None:
        self._seed()
        recent = get_recent_transactions(USER, limit=3)
        self.assertEqual([t.id for t in recent], ["pay_1", "pay_2", "pay_3"])

    def test_empty_user_is_all_zeros_not_placeholders(self) -> None:
        dash = spend_dashboard("nobody", "month")
        self.assertEqual(dash["total_spent"], 0.0)
        self.assertEqual(dash["by_category"], {})
        self.assertEqual(dash["by_merchant"], {})
        self.assertEqual(dash["recent_transactions"], [])
        self.assertEqual(dash["balance_comparison"], {"has_budget": False})

    # --- balance comparison --------------------------------------------

    def test_balance_comparison_no_budget(self) -> None:
        self.assertEqual(get_balance_comparison(USER), {"has_budget": False})

    def test_balance_comparison_under_budget(self) -> None:
        set_budget(USER, Budget(hard_limit=10000.0))
        spend_tracker.get_tracker(USER).committed = 6000.0
        cmp = get_balance_comparison(USER)
        self.assertTrue(cmp["has_budget"])
        self.assertEqual(cmp["limit"], 10000.0)
        self.assertEqual(cmp["spent"], 6000.0)
        self.assertEqual(cmp["remaining"], 4000.0)
        self.assertEqual(cmp["percent_used"], 60.0)
        self.assertFalse(cmp["over_budget"])
        self.assertEqual(cmp["over_by"], 0.0)

    def test_balance_comparison_flags_over_budget(self) -> None:
        set_budget(USER, Budget(hard_limit=5000.0))
        spend_tracker.get_tracker(USER).committed = 6250.0
        cmp = get_balance_comparison(USER)
        self.assertTrue(cmp["over_budget"])
        self.assertEqual(cmp["over_by"], 1250.0)
        self.assertEqual(cmp["remaining"], -1250.0)
        self.assertEqual(cmp["percent_used"], 125.0)

    # --- idempotency --------------------------------------------------

    def _payment(self, pid: str, amount_paise: int) -> dict:
        return {
            "id": pid,
            "amount": amount_paise,
            "order_id": "order_xyz",
            "created_at": int((datetime.now(timezone.utc) - timedelta(days=1)).timestamp()),
            "notes": {"user_id": USER, "category": "electronics", "merchant": "Croma"},
        }

    def _product(self) -> Product:
        return Product(id="p1", title="Headphones", price=0.0, seller="Croma", category="electronics")

    def test_duplicate_webhook_does_not_double_count(self) -> None:
        set_budget(USER, Budget(hard_limit=10000.0))
        payment = self._payment("pay_dup", 300000)  # ₹3000.00

        record_transaction(USER, payment, self._product())
        record_transaction(USER, payment, self._product())   # redelivered
        record_transaction(USER, payment, self._product())   # again

        rows = query_transactions(USER)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].amount, 3000.0)

        cmp = get_balance_comparison(USER)
        self.assertEqual(cmp["spent"], 3000.0)          # bumped exactly once
        self.assertEqual(get_spend_by_category(USER, "all"), {"electronics": 3000.0})

    def test_distinct_payments_accumulate(self) -> None:
        set_budget(USER, Budget(hard_limit=10000.0))
        record_transaction(USER, self._payment("pay_a", 150000), self._product())
        record_transaction(USER, self._payment("pay_b", 250000), self._product())
        self.assertEqual(len(query_transactions(USER)), 2)
        self.assertEqual(get_balance_comparison(USER)["spent"], 4000.0)


if __name__ == "__main__":
    unittest.main()
