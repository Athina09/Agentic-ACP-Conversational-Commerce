"""
Durable store for captured-payment Transactions.

The rest of this service keeps state in per-session dicts (SESSION_BUDGETS,
SESSION_SPEND, ...). Spend history can't live there: a dashboard has to survive
restarts and be queryable by date range, so this one module uses SQLite.

Idempotency: the table's PRIMARY KEY is the Razorpay payment_id, and every write
goes through `INSERT ... ON CONFLICT DO NOTHING`. A redelivered webhook is a
no-op — `upsert_transaction` returns False and the caller skips the spend bump.
"""

from __future__ import annotations

import os
import sqlite3
import threading
from datetime import datetime
from pathlib import Path

from transaction_models import Transaction

_DB_PATH = os.getenv(
    "SPEND_DB_PATH", str(Path(__file__).resolve().parent / "spend.db")
)
_lock = threading.Lock()
_conn: sqlite3.Connection | None = None


def _connect() -> sqlite3.Connection:
    global _conn
    if _conn is not None:
        return _conn
    # check_same_thread=False + a module lock: FastAPI serves this from a threadpool.
    conn = sqlite3.connect(_DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS transactions (
            id         TEXT PRIMARY KEY,
            user_id    TEXT NOT NULL,
            amount     REAL NOT NULL,
            category   TEXT NOT NULL DEFAULT 'uncategorized',
            merchant   TEXT NOT NULL DEFAULT 'unknown',
            timestamp  TEXT NOT NULL,
            order_id   TEXT NOT NULL DEFAULT ''
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS ix_txn_user_time ON transactions (user_id, timestamp)"
    )
    conn.commit()
    _conn = conn
    return conn


def _iso(value: datetime) -> str:
    return value.isoformat()


def upsert_transaction(txn: Transaction) -> bool:
    """
    Insert one transaction. Returns True if a new row was written, False if a
    row with this payment_id already existed (duplicate webhook delivery).
    """
    with _lock:
        conn = _connect()
        cur = conn.execute(
            """
            INSERT INTO transactions (id, user_id, amount, category, merchant, timestamp, order_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO NOTHING
            """,
            (
                txn.id,
                txn.user_id,
                float(txn.amount),
                txn.category or "uncategorized",
                txn.merchant or "unknown",
                _iso(txn.timestamp),
                txn.order_id or "",
            ),
        )
        conn.commit()
        return cur.rowcount > 0


def _row_to_txn(row: sqlite3.Row) -> Transaction:
    return Transaction(
        id=row["id"],
        user_id=row["user_id"],
        amount=row["amount"],
        category=row["category"],
        merchant=row["merchant"],
        timestamp=datetime.fromisoformat(row["timestamp"]),
        order_id=row["order_id"],
    )


def query_transactions(user_id: str, since: datetime | None = None) -> list[Transaction]:
    """All of a user's transactions at/after `since` (None = all time), newest first."""
    with _lock:
        conn = _connect()
        if since is None:
            rows = conn.execute(
                "SELECT * FROM transactions WHERE user_id = ? ORDER BY timestamp DESC",
                (user_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM transactions WHERE user_id = ? AND timestamp >= ? "
                "ORDER BY timestamp DESC",
                (user_id, _iso(since)),
            ).fetchall()
    return [_row_to_txn(r) for r in rows]


def recent_transactions(user_id: str, limit: int = 20) -> list[Transaction]:
    with _lock:
        conn = _connect()
        rows = conn.execute(
            "SELECT * FROM transactions WHERE user_id = ? ORDER BY timestamp DESC LIMIT ?",
            (user_id, max(1, int(limit))),
        ).fetchall()
    return [_row_to_txn(r) for r in rows]


# --- test / maintenance helpers -----------------------------------------------

def _reset_for_tests(db_path: str | None = None) -> None:
    """Point the store at a fresh DB (used by test_spend_analytics)."""
    global _conn, _DB_PATH
    with _lock:
        if _conn is not None:
            _conn.close()
            _conn = None
        _DB_PATH = db_path or ":memory:"
