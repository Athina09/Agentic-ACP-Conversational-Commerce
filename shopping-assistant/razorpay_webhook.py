"""
Razorpay webhook: turn a verified `payment.captured` event into a Transaction
row and a SpendTracker.committed bump.

This service had no webhook handler before — the checkout it does today is a
state machine only. This module adds the real one:

  1. `verify_webhook_signature` — HMAC-SHA256 of the raw body against
     RAZORPAY_WEBHOOK_SECRET, constant-time compared to the X-Razorpay-Signature
     header. A request that fails this is rejected before anything is read.
  2. `record_transaction` — idempotent insert keyed by payment_id, plus (only on
     a genuinely new row) the same `committed` update the rest of Budget
     Intelligence already relies on.

Nothing here trusts a frontend callback: transactions are written only from the
verified server-to-server webhook.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
from datetime import datetime, timezone

from models import Product
from spend_tracker import get_tracker
from transaction_models import Transaction
from transaction_store import upsert_transaction

logger = logging.getLogger(__name__)

_WEBHOOK_SECRET = os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip()


class WebhookError(RuntimeError):
    """Signature missing/invalid, or the body isn't a usable event."""


def webhook_configured() -> bool:
    return bool(_WEBHOOK_SECRET)


def verify_webhook_signature(payload: bytes, signature: str | None) -> bool:
    """
    True when `signature` (X-Razorpay-Signature) is the HMAC-SHA256 of the raw
    request body under RAZORPAY_WEBHOOK_SECRET. Constant-time comparison.
    """
    if not _WEBHOOK_SECRET or not signature:
        return False
    expected = hmac.new(
        _WEBHOOK_SECRET.encode("utf-8"), payload, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


def _product_from_notes(notes: dict) -> Product:
    """Minimal Product from Razorpay order `notes` when there's no catalog lookup."""
    return Product(
        id=str(notes.get("product_id") or notes.get("item_id") or "unknown"),
        title=str(notes.get("product_title") or notes.get("title") or "Purchase"),
        price=0.0,
        seller=str(notes.get("merchant") or notes.get("seller") or "unknown"),
        category=str(notes.get("category") or "uncategorized"),
        source="razorpay",
        source_type="ucp",
    )


def _timestamp(payment: dict) -> datetime:
    created = payment.get("created_at")
    if isinstance(created, (int, float)):
        return datetime.fromtimestamp(created, tz=timezone.utc)
    return datetime.now(timezone.utc)


def record_transaction(user_id: str, payment: dict, product: Product) -> None:
    """
    Persist one captured payment and, if it's new, add it to committed spend.

    `payment` is the Razorpay payment entity (payload.payment.entity). Its
    `amount` is in paise. Safe to call repeatedly for the same payment_id —
    duplicates are ignored and spend is bumped at most once.
    """
    payment_id = str(payment.get("id") or "").strip()
    if not payment_id:
        raise WebhookError("payment entity has no id")

    amount_paise = payment.get("amount") or 0
    try:
        amount = round(float(amount_paise) / 100.0, 2)
    except (TypeError, ValueError):
        amount = 0.0

    notes = payment.get("notes") if isinstance(payment.get("notes"), dict) else {}

    txn = Transaction(
        id=payment_id,
        user_id=user_id,
        amount=amount,
        category=(product.category or notes.get("category") or "uncategorized"),
        merchant=(product.seller or notes.get("merchant") or "unknown"),
        timestamp=_timestamp(payment),
        order_id=str(payment.get("order_id") or notes.get("order_id") or ""),
    )

    inserted = upsert_transaction(txn)
    if not inserted:
        logger.info("razorpay webhook: payment %s already recorded, skipping", payment_id)
        return

    # Alongside the transaction row — not instead of it — keep the existing
    # Budget Intelligence signal in step. Committed is stored per id string
    # (session_id today, user_id here — callers pass the same value).
    tracker = get_tracker(user_id)
    tracker.committed = round(tracker.committed + amount, 2)
    logger.info(
        "razorpay webhook: recorded payment %s (%.2f) for %s; committed=%.2f",
        payment_id, amount, user_id, tracker.committed,
    )


def handle_webhook_event(event: dict) -> dict:
    """
    Process one already-verified webhook body. Only acts on `payment.captured`;
    every other event is acknowledged and ignored.

    `user_id` is read from the payment's `notes.user_id` (set when the order is
    created). Returns a small summary for the HTTP response.
    """
    kind = event.get("event")
    if kind != "payment.captured":
        return {"handled": False, "event": kind}

    try:
        payment = event["payload"]["payment"]["entity"]
    except (KeyError, TypeError) as exc:
        raise WebhookError("payment.captured payload missing payment entity") from exc

    notes = payment.get("notes") if isinstance(payment.get("notes"), dict) else {}
    user_id = str(notes.get("user_id") or notes.get("session_id") or "").strip()
    if not user_id:
        raise WebhookError("payment notes carry no user_id")

    record_transaction(user_id, payment, _product_from_notes(notes))
    return {"handled": True, "event": kind, "payment_id": payment.get("id"), "user_id": user_id}
