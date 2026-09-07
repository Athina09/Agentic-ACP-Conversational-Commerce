"""
Transaction record — one captured payment.

`id` is the Razorpay `payment_id`. It is the primary key everywhere (store,
upserts, dedupe) so a webhook that Razorpay redelivers can never create a
second row or double-count spend.
"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class Transaction(BaseModel):
    id: str                       # Razorpay payment_id — idempotency key
    user_id: str
    amount: float                 # major units (INR), not paise
    category: str
    merchant: str
    timestamp: datetime
    order_id: str = ""

    model_config = {"extra": "ignore"}


class RecentTransactionsResponse(BaseModel):
    user_id: str
    transactions: list[Transaction] = Field(default_factory=list)
