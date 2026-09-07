"""
Gemini function-calling agent.

Gemini never invents catalog rows. It may only talk about products returned by
get_top_products or universal_product_search / refine_search.
"""

from __future__ import annotations

import logging
from typing import Any

import google.generativeai as genai
from google.generativeai.types import FunctionDeclaration, Tool

import config
from budget_engine import basket_result_payload, optimize_basket
from budget_models import Budget, get_budget, set_budget as store_budget
from bundle_builder import (
    UnsupportedBundleType,
    add_delivery_summary,
    build_bundle,
    build_emergency_bundle,
)
from bundle_templates import list_bundle_types
from guided_bundle import get_guided_questions
from discovery_service import (
    find_cheaper,
    find_faster,
    find_similar_products,
    flatten_groups,
    lookup_group,
    remember_groups,
    universal_search_grouped,
)
from models import Product, ProductGroup, RankedSearchResult
from ranking import search_ranked
from spend_tracker import get_tracker

logger = logging.getLogger(__name__)

SessionHistory = list[dict[str, Any]]
SESSIONS: dict[str, SessionHistory] = {}

SYSTEM_INSTRUCTION = """You are a shopping assistant for India.

Tools:
- get_top_products: Quick Commerce ranked list (legacy).
- universal_product_search: search all registered merchants (UCP, ACP, Quick Commerce, SerpApi), grouped by the same item.
- refine_search: cheaper / faster / similar offers for a group_id from the last universal_product_search.

Budget tools:
- set_budget: call whenever the user states or changes a budget ("under 2000",
  "around 5k, best value", "money no object, premium only").
- get_budget_optimized_basket: call when the user wants a multi-category basket
  kept within budget. Pass the category keywords as a list.
- get_spend_status: call when the user asks how much is left or already spent.

Rules:
- Never invent a product, price, rating, URL, seller, or stock status.
- Only mention products and sellers present in the tool JSON.
- If found < requested, say how many you actually found. Do not pad the list.
- Prefer universal_product_search when the user wants comparison across stores.
- When refining, pass the group_id from the previous tool result (g-1, g-2, ...).
- Reply in the user's language. Keep it short, then the API will attach cards.

Budget rules (strict):
- NEVER compute, estimate, round, or guess budget totals, remaining amounts,
  landed costs, or trade-off savings yourself. Quote only the numbers returned
  by set_budget / get_budget_optimized_basket / get_spend_status.
- "landed_cost" / "total_cost" already include tax, shipping and discounts. Do
  not add your own tax or delivery fees on top.
- If a basket comes back with status "infeasible", say which category failed and
  relay each suggested swap exactly (from -> to, saves X). Do not present the
  basket as final.
"""

GET_TOP_PRODUCTS = FunctionDeclaration(
    name="get_top_products",
    description=(
        "Search live catalog sources and return the top in-stock products. "
        "Use count for 'top 10' style asks. Use max_price for budgets like under 2000."
    ),
    parameters={
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "description": "Short English catalog keywords, e.g. bluetooth earphones",
            },
            "count": {
                "type": "integer",
                "description": "How many products to return after ranking. Default 10.",
            },
            "max_price": {
                "type": "number",
                "description": "Optional maximum price in INR.",
            },
        },
        "required": ["query"],
    },
)

UNIVERSAL_PRODUCT_SEARCH = FunctionDeclaration(
    name="universal_product_search",
    description=(
        "Fan-out search across UCP, ACP, Quick Commerce, and SerpApi. "
        "Returns grouped offers for the same product so you can compare sellers."
    ),
    parameters={
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "Short English catalog keywords."},
            "count": {"type": "integer", "description": "Max groups to return. Default 10."},
        },
        "required": ["query"],
    },
)

REFINE_SEARCH = FunctionDeclaration(
    name="refine_search",
    description=(
        "Compare offers in a product group from the last universal_product_search. "
        "mode=cheaper sorts by price, faster by delivery ETA, similar finds nearby products."
    ),
    parameters={
        "type": "object",
        "properties": {
            "product_group_id": {
                "type": "string",
                "description": "group_id from the previous universal_product_search, e.g. g-1",
            },
            "mode": {
                "type": "string",
                "enum": ["cheaper", "faster", "similar"],
            },
        },
        "required": ["product_group_id", "mode"],
    },
)


SET_BUDGET = FunctionDeclaration(
    name="set_budget",
    description=(
        "Record the shopper's budget parsed from natural language such as "
        "'under 2000', 'best value around 5k', 'premium, price no object'. "
        "Stored per session and used by every later budget calculation. "
        "Omit a field to leave it unchanged."
    ),
    parameters={
        "type": "object",
        "properties": {
            "hard_limit": {
                "type": "number",
                "description": "Absolute ceiling in INR the basket must never cross.",
            },
            "soft_target": {
                "type": "number",
                "description": "Preferred spend in INR; exceeding it is flagged, not blocked.",
            },
            "mode": {
                "type": "string",
                "enum": ["cheapest", "best_value", "premium"],
                "description": "Ranking preference. Default best_value.",
            },
            "scope": {
                "type": "string",
                "enum": ["basket", "per_item"],
                "description": "Whether the limit is for the whole basket or each item. Default basket.",
            },
        },
        "required": [],
    },
)

GET_BUDGET_OPTIMIZED_BASKET = FunctionDeclaration(
    name="get_budget_optimized_basket",
    description=(
        "For each category keyword, search live merchants, then pick the best "
        "in-budget product per category using the session budget. Returns the "
        "chosen basket with real landed costs and remaining headroom, or status "
        "'infeasible' with the failing category and cheaper-swap suggestions."
    ),
    parameters={
        "type": "object",
        "properties": {
            "categories": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Category search terms, e.g. ['running shoes', 'yoga mat'].",
            },
        },
        "required": ["categories"],
    },
)

GET_SPEND_STATUS = FunctionDeclaration(
    name="get_spend_status",
    description=(
        "Return the session's committed spend, pending cart total, active budget, "
        "and remaining headroom. Use these exact numbers; never estimate them."
    ),
    parameters={"type": "object", "properties": {}, "required": []},
)

GET_BUNDLE_GUIDED_QUESTIONS = FunctionDeclaration(
    name="get_bundle_guided_questions",
    description=(
        "Return the 2-3 short clarifying questions to ask before building a bundle "
        "(e.g. days, budget, preferred brands). Call this FIRST whenever the "
        "shopper wants a bundle, ask the questions conversationally, collect the "
        "answers, then call build_bundle. Do not guess the budget or preferences."
    ),
    parameters={
        "type": "object",
        "properties": {
            "bundle_type": {
                "type": "string",
                "enum": list_bundle_types(),
                "description": "Which bundle the shopper wants.",
            }
        },
        "required": ["bundle_type"],
    },
)

BUILD_BUNDLE = FunctionDeclaration(
    name="build_bundle",
    description=(
        "Turn one high-level request ('outfit', 'travel kit', 'wedding shopping') "
        "into a complete bundle: the module decomposes it into sub-categories from "
        "a fixed template, searches live merchants per category, and fills each "
        "one against the session budget. Returns the chosen item per category, the "
        "total, a delivery summary, and status 'infeasible' + the failing category "
        "if the budget can't cover everything. "
        "Before calling this, call get_bundle_guided_questions and ask the shopper "
        "those questions (set the budget from their answer via set_budget). "
        "ONLY the bundle_type values in the enum are valid — if the shopper asks "
        "for a bundle type not listed, tell them it isn't available; do not invent "
        "a category list."
    ),
    parameters={
        "type": "object",
        "properties": {
            "bundle_type": {
                "type": "string",
                "enum": list_bundle_types(),
                "description": "Which predefined bundle to build.",
            }
        },
        "required": ["bundle_type"],
    },
)

BUILD_EMERGENCY_BUNDLE = FunctionDeclaration(
    name="build_emergency_bundle",
    description=(
        "Last-minute / urgent variant of build_bundle. Same pipeline but ranks "
        "candidates by fastest delivery instead of best value, picking the "
        "soonest in-stock option per category. Still respects the session budget's "
        "hard limit. Use when the shopper says they need something urgently / "
        "today / last minute."
    ),
    parameters={
        "type": "object",
        "properties": {
            "need": {
                "type": "string",
                "description": (
                    "What they need urgently — a bundle type name for a shortened "
                    "template, or a free phrase for a single essentials pick."
                ),
            }
        },
        "required": ["need"],
    },
)


def _configure() -> None:
    if not config.GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not set")
    genai.configure(api_key=config.GEMINI_API_KEY)


def _model() -> genai.GenerativeModel:
    _configure()
    return genai.GenerativeModel(
        model_name=config.GEMINI_MODEL,
        system_instruction=SYSTEM_INSTRUCTION,
        tools=[
            Tool(
                function_declarations=[
                    GET_TOP_PRODUCTS,
                    UNIVERSAL_PRODUCT_SEARCH,
                    REFINE_SEARCH,
                    SET_BUDGET,
                    GET_BUDGET_OPTIMIZED_BASKET,
                    GET_SPEND_STATUS,
                    GET_BUNDLE_GUIDED_QUESTIONS,
                    BUILD_BUNDLE,
                    BUILD_EMERGENCY_BUNDLE,
                ]
            )
        ],
    )


def get_top_products(
    query: str,
    count: int = 10,
    max_price: float | None = None,
) -> RankedSearchResult:
    requested = max(1, min(int(count or 10), 20))
    return search_ranked(query, requested, max_price=max_price)


async def _call_tool(
    session_id: str,
    name: str,
    args: dict[str, Any],
) -> tuple[dict[str, Any], list[Product] | None, list[ProductGroup] | None]:
    if name == "get_top_products":
        query = str(args.get("query") or "").strip()
        count = int(args.get("count") or 10)
        max_price = args.get("max_price")
        max_price_f = float(max_price) if max_price is not None else None
        result = get_top_products(query, count, max_price_f)
        return result.model_dump(), result.products, None

    if name == "universal_product_search":
        query = str(args.get("query") or "").strip()
        count = int(args.get("count") or 10)
        groups = await universal_search_grouped(query, count)
        remember_groups(session_id, groups)
        payload = {
            "query": query,
            "group_count": len(groups),
            "groups": [group.model_dump() for group in groups],
            "note": "Only mention products, prices, and sellers listed here.",
        }
        return payload, flatten_groups(groups), groups

    if name == "refine_search":
        group_id = str(args.get("product_group_id") or "").strip()
        mode = str(args.get("mode") or "").strip().lower()
        group = lookup_group(session_id, group_id)
        if group is None:
            return {"error": f"unknown product_group_id {group_id}"}, None, None
        from discovery_service import SESSION_FLAT

        all_products = SESSION_FLAT.get(session_id, flatten_groups([group]))
        if mode == "cheaper":
            products = find_cheaper(group)
        elif mode == "faster":
            products = find_faster(group)
        elif mode == "similar":
            products = find_similar_products(group, all_products)
        else:
            return {"error": f"unknown mode {mode}"}, None, None
        payload = {
            "product_group_id": group_id,
            "mode": mode,
            "products": [item.model_dump() for item in products],
            "note": "Only mention products, prices, and sellers listed here.",
        }
        return payload, products, None

    if name == "set_budget":
        current = get_budget(session_id)

        def _num(key: str, fallback: float | None) -> float | None:
            value = args.get(key)
            return float(value) if value is not None else fallback

        updated = Budget(
            hard_limit=_num("hard_limit", current.hard_limit),
            soft_target=_num("soft_target", current.soft_target),
            mode=str(args.get("mode") or current.mode),
            scope=str(args.get("scope") or current.scope),
            currency=current.currency,
        )
        store_budget(session_id, updated)
        return (
            {
                "budget": updated.model_dump(),
                "note": "Budget saved. All later basket / spend numbers come from the tools.",
            },
            None,
            None,
        )

    if name == "get_budget_optimized_basket":
        raw_cats = args.get("categories") or []
        terms = [str(term).strip() for term in raw_cats if str(term).strip()]
        budget = get_budget(session_id)
        categories: dict[str, list[Product]] = {}
        for term in terms:
            groups = await universal_search_grouped(term, 10)
            categories[term] = flatten_groups(groups)
        result = optimize_basket(categories, budget)
        payload = basket_result_payload(result, budget, categories)
        chosen = list(result["basket"].values())
        return payload, chosen or None, None

    if name == "get_bundle_guided_questions":
        bundle_type = str(args.get("bundle_type") or "").strip().lower()
        questions = get_guided_questions(bundle_type)
        if not questions:
            return (
                {"error": f"unknown bundle type {bundle_type!r}", "supported_bundle_types": list_bundle_types()},
                None,
                None,
            )
        return (
            {
                "bundle_type": bundle_type,
                "questions": questions,
                "note": "Ask these one at a time, conversationally. Then set_budget from the "
                "budget answer and call build_bundle. Do not guess these values.",
            },
            None,
            None,
        )

    if name in ("build_bundle", "build_emergency_bundle"):
        budget = get_budget(session_id)
        # Only pass a Budget through if the shopper actually set a limit/mode.
        active_budget = budget if (budget and budget.hard_limit is not None) else None
        try:
            if name == "build_bundle":
                bundle = await build_bundle(str(args.get("bundle_type") or ""), active_budget)
            else:
                bundle = await build_emergency_bundle(str(args.get("need") or ""), active_budget)
        except UnsupportedBundleType as exc:
            return (
                {
                    "error": str(exc),
                    "supported_bundle_types": list_bundle_types(),
                    "note": "Tell the shopper this bundle type isn't available. Do not invent one.",
                },
                None,
                None,
            )
        bundle = add_delivery_summary(bundle)
        chosen = list(bundle.items.values())
        payload = bundle.model_dump()
        payload["note"] = (
            "Only mention the items, prices and sellers in this bundle. "
            "If status is 'infeasible', tell the shopper which category "
            "(category_failed) couldn't be filled and suggest raising the budget."
        )
        return payload, chosen or None, None

    if name == "get_spend_status":
        budget = get_budget(session_id)
        tracker = get_tracker(session_id)
        return (
            {
                "budget": budget.model_dump(),
                "committed": tracker.committed,
                "pending": tracker.pending,
                "remaining": tracker.remaining(budget),
                "note": "These are the only valid spend numbers. Do not recompute them.",
            },
            None,
            None,
        )

    return {"error": f"unknown tool {name}"}, None, None


def _function_call_part(response: Any) -> Any | None:
    try:
        parts = response.candidates[0].content.parts
    except (IndexError, AttributeError):
        return None
    for part in parts:
        fc = getattr(part, "function_call", None)
        if fc and getattr(fc, "name", None):
            return fc
    return None


async def handle_chat(session_id: str, message: str) -> tuple[str, list[Product] | None, list[ProductGroup] | None]:
    history = SESSIONS.setdefault(session_id, [])
    model = _model()
    chat = model.start_chat(history=history)
    products: list[Product] | None = None
    groups: list[ProductGroup] | None = None

    response = chat.send_message(message)
    # Allow a short chain, e.g. set_budget -> get_budget_optimized_basket -> reply.
    for _ in range(4):
        fn = _function_call_part(response)
        if not fn:
            break
        args = dict(fn.args) if fn.args else {}
        payload, products, groups = await _call_tool(session_id, fn.name, args)
        response = chat.send_message(
            genai.protos.Content(
                parts=[
                    genai.protos.Part(
                        function_response=genai.protos.FunctionResponse(
                            name=fn.name,
                            response=payload,
                        )
                    )
                ]
            )
        )

    reply = (getattr(response, "text", None) or "").strip()
    if not reply:
        if products:
            reply = f"I found {len(products)} matching products."
        else:
            reply = "I could not complete that search just now. Try again?"

    SESSIONS[session_id] = list(chat.history)
    return reply, products, groups
