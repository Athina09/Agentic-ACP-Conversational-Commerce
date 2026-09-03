"""
Gemini function-calling agent.

Gemini never invents catalog rows. It may only talk about products returned by
get_top_products → fetch_products + rank_and_trim.
"""

from __future__ import annotations

import logging
from typing import Any

import google.generativeai as genai
from google.generativeai.types import FunctionDeclaration, Tool

import config
from models import Product, RankedSearchResult
from ranking import search_ranked

logger = logging.getLogger(__name__)

# In-memory session store. Swap this dict for Redis later:
#   key: session_id
#   value: list of genai Content dicts (role + parts)
SessionHistory = list[dict[str, Any]]
SESSIONS: dict[str, SessionHistory] = {}

SYSTEM_INSTRUCTION = """You are a shopping assistant for India.

You have one tool: get_top_products. Use it whenever the user wants products,
a top-N list, a budget filter, or a follow-up that still needs catalog facts.

Rules:
- Never invent a product, price, rating, URL, or stock status.
- Only mention products present in the tool result.
- If found < requested, say how many you actually found. Do not pad the list.
- Call get_top_products with short English marketplace keywords from THIS message
  (example: "bluetooth earphones"), not a leftover item from earlier in the chat
  unless the user is clearly refining the same search.
- Reply in the user's language. Keep it short, then the API will attach cards.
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


def _configure() -> None:
    if not config.GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not set")
    genai.configure(api_key=config.GEMINI_API_KEY)


def _model() -> genai.GenerativeModel:
    _configure()
    return genai.GenerativeModel(
        model_name=config.GEMINI_MODEL,
        system_instruction=SYSTEM_INSTRUCTION,
        tools=[Tool(function_declarations=[GET_TOP_PRODUCTS])],
    )


def get_top_products(
    query: str,
    count: int = 10,
    max_price: float | None = None,
) -> RankedSearchResult:
    requested = max(1, min(int(count or 10), 20))
    return search_ranked(query, requested, max_price=max_price)


def _call_tool(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], list[Product] | None]:
    if name != "get_top_products":
        return {"error": f"unknown tool {name}"}, None
    query = str(args.get("query") or "").strip()
    count = int(args.get("count") or 10)
    max_price = args.get("max_price")
    max_price_f = float(max_price) if max_price is not None else None
    result = get_top_products(query, count, max_price_f)
    payload = result.model_dump()
    return payload, result.products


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


def handle_chat(session_id: str, message: str) -> tuple[str, list[Product] | None]:
    history = SESSIONS.setdefault(session_id, [])
    model = _model()
    chat = model.start_chat(history=history)
    products: list[Product] | None = None

    response = chat.send_message(message)
    # At most two tool rounds so a follow-up refine can search again.
    for _ in range(2):
        fn = _function_call_part(response)
        if not fn:
            break
        args = dict(fn.args) if fn.args else {}
        payload, products = _call_tool(fn.name, args)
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

    # Persist chat.history. Shape is list[Content]; dump to JSON for Redis later.
    SESSIONS[session_id] = list(chat.history)
    return reply, products
