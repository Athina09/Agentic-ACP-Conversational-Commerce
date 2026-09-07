"""
Cart data model + per-session cart store.

`landed_cost` on a CartItem is the PER-UNIT landed cost from the Budget
Intelligence module (tax + shipping - discounts), never the raw listed price.
`Cart.total` is the sum of `landed_cost * quantity` across items, minus any
applied coupon (see coupon_engine.apply_best_coupon).
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from models import Product


class CartItem(BaseModel):
    product: Product
    quantity: int
    merchant_id: str
    landed_cost: float  # per-unit, from budget_engine / landed_cost.py

    @property
    def line_total(self) -> float:
        return round(self.landed_cost * self.quantity, 2)


class Cart(BaseModel):
    id: str
    items: list[CartItem]
    total: float
    applied_coupons: list[str] = Field(default_factory=list)
    delivery_estimate: str | None = None


def items_subtotal(items: list[CartItem]) -> float:
    return round(sum(item.landed_cost * item.quantity for item in items), 2)


# Per-session cart store, mirroring SESSION_BUDGETS / SESSION_STATES.
SESSION_CARTS: dict[str, Cart] = {}


def get_cart(session_id: str) -> Cart | None:
    return SESSION_CARTS.get(session_id)


def set_cart(session_id: str, cart: Cart) -> Cart:
    SESSION_CARTS[session_id] = cart
    return cart


def clear_cart(session_id: str) -> None:
    SESSION_CARTS.pop(session_id, None)
