"""FastAPI entrypoint: /chat, /health, /discover, /budget*, /webhooks/razorpay, /spend-dashboard."""

from __future__ import annotations

import json
import logging

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from budget_engine import basket_result_payload, optimize_basket
from budget_models import Budget, get_budget, set_budget
from bundle_builder import (
    UnsupportedBundleType,
    add_delivery_summary,
    build_bundle,
    build_emergency_bundle,
)
from bundle_intent import detect_bundle_intent
from bundle_models import (
    Bundle,
    BundleBuildRequest,
    BuildFromAnswersRequest,
    EmergencyBundleRequest,
    SearchRequest,
)
from bundle_templates import get_templates, is_supported, list_bundle_types
from guided_bundle import build_bundle_from_answers, get_guided_questions
from discovery_service import flatten_groups, remember_groups, universal_search_grouped
from gemini_agent import handle_chat
from razorpay_webhook import (
    WebhookError,
    handle_webhook_event,
    verify_webhook_signature,
    webhook_configured,
)
from spend_analytics import spend_dashboard
from models import (
    BasketOptimizeRequest,
    BudgetRequest,
    BudgetStatusResponse,
    ChatRequest,
    ChatResponse,
    DiscoverResponse,
    Product,
)
from spend_tracker import get_tracker

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Conversational Shopping Assistant", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/discover", response_model=DiscoverResponse)
async def discover(
    query: str = Query(..., min_length=1),
    count: int = Query(10, ge=1, le=40),
) -> DiscoverResponse:
    groups = await universal_search_grouped(query, count)
    remember_groups("discover", groups)
    return DiscoverResponse(
        query=query,
        requested=count,
        group_count=len(groups),
        groups=groups,
    )


@app.post("/chat", response_model=ChatResponse)
async def chat(body: ChatRequest) -> ChatResponse:
    message = body.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="message is required")
    try:
        reply, products, groups = await handle_chat(body.session_id.strip() or "default", message)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception:
        logger.exception("chat failed")
        raise HTTPException(status_code=500, detail="Chat failed") from None
    if products is None and groups:
        products = flatten_groups(groups)
    return ChatResponse(reply=reply, products=products, groups=groups)


@app.post("/budget", response_model=Budget)
def set_budget_endpoint(body: BudgetRequest) -> Budget:
    session_id = body.session_id.strip() or "default"
    return set_budget(session_id, body.budget)


@app.get("/budget/status", response_model=BudgetStatusResponse)
def budget_status(session_id: str = Query(..., min_length=1)) -> BudgetStatusResponse:
    session_id = session_id.strip() or "default"
    budget = get_budget(session_id)
    tracker = get_tracker(session_id)
    return BudgetStatusResponse(
        session_id=session_id,
        budget=budget,
        committed=tracker.committed,
        pending=tracker.pending,
        remaining=tracker.remaining(budget),
    )


@app.post("/webhooks/razorpay")
async def razorpay_webhook(request: Request) -> dict:
    """
    Razorpay server-to-server webhook. The raw body is verified against
    RAZORPAY_WEBHOOK_SECRET before anything is parsed; `payment.captured` events
    are turned into a Transaction row + a committed-spend bump. Everything else
    is acknowledged and ignored.
    """
    if not webhook_configured():
        raise HTTPException(status_code=503, detail="RAZORPAY_WEBHOOK_SECRET is not set")

    raw = await request.body()
    signature = request.headers.get("x-razorpay-signature")
    if not verify_webhook_signature(raw, signature):
        raise HTTPException(status_code=400, detail="invalid webhook signature")

    try:
        event = json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="webhook body is not JSON") from exc

    try:
        return handle_webhook_event(event)
    except WebhookError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception:
        logger.exception("razorpay webhook handling failed")
        raise HTTPException(status_code=500, detail="webhook handling failed") from None


@app.get("/spend-dashboard")
def spend_dashboard_endpoint(
    user_id: str = Query(..., min_length=1),
    period: str = Query("month", pattern="^(week|month|all)$"),
) -> dict:
    """One call: totals, category / merchant breakdowns, daily trend, budget-vs-
    actual, and recent transactions for the user."""
    return spend_dashboard(user_id.strip(), period)


@app.get("/bundles/templates")
def bundle_templates_endpoint() -> dict:
    """Available bundle types + their category decomposition (for home-page cards)."""
    return {"bundle_types": list_bundle_types(), "templates": get_templates()}


@app.post("/bundles/build", response_model=Bundle)
async def build_bundle_endpoint(body: BundleBuildRequest) -> Bundle:
    try:
        bundle = await build_bundle(body.bundle_type, body.budget, body.profile)
    except UnsupportedBundleType as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return add_delivery_summary(bundle)


@app.post("/bundles/build-emergency", response_model=Bundle)
async def build_emergency_bundle_endpoint(body: EmergencyBundleRequest) -> Bundle:
    need = body.need.strip()
    if not need:
        raise HTTPException(status_code=400, detail="need is required")
    bundle = await build_emergency_bundle(need, body.budget)
    return add_delivery_summary(bundle)


@app.get("/bundles/guided-questions")
def guided_questions_endpoint(bundle_type: str = Query(..., min_length=1)) -> dict:
    """The 2-3 clarifying questions to ask before building this bundle."""
    key = bundle_type.strip().lower()
    if not is_supported(key):
        raise HTTPException(
            status_code=422,
            detail=f"unknown bundle type {bundle_type!r}; supported: {', '.join(list_bundle_types())}",
        )
    return {"bundle_type": key, "questions": get_guided_questions(key)}


@app.post("/bundles/build-from-answers", response_model=Bundle)
async def build_from_answers_endpoint(body: BuildFromAnswersRequest) -> Bundle:
    try:
        bundle = await build_bundle_from_answers(body.bundle_type, body.answers)
    except UnsupportedBundleType as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return add_delivery_summary(bundle)


@app.post("/search")
async def search_endpoint(body: SearchRequest) -> dict:
    """
    One search box. If the query reads like a set ("wedding shopping", "college
    essentials", "going on a trip") return a *dismissible* bundle suggestion
    alongside the original query; otherwise a normal product list. A bundle
    never silently replaces the plain search.
    """
    query = body.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="query is required")

    bundle_type = detect_bundle_intent(query)
    if bundle_type:
        preview = add_delivery_summary(await build_bundle(bundle_type, body.budget))
        return {
            "type": "bundle_suggestion",
            "bundle_type": bundle_type,
            "preview": preview.model_dump(),
            "original_query": query,
            "message": (
                f"Looks like you're shopping for a {bundle_type} set — want the full "
                f"bundle, or just search “{query}” as one item?"
            ),
        }

    groups = await universal_search_grouped(query, 12)
    return {
        "type": "product_list",
        "original_query": query,
        "results": [p.model_dump() for p in flatten_groups(groups)],
    }


@app.post("/budget/optimize-basket")
async def optimize_basket_endpoint(body: BasketOptimizeRequest) -> dict:
    session_id = body.session_id.strip() or "default"
    budget = get_budget(session_id)
    # One live discovery fan-out per category, reduced to a flat candidate list.
    categories: dict[str, list[Product]] = {}
    for term in body.categories:
        term = term.strip()
        if not term:
            continue
        groups = await universal_search_grouped(term, 10)
        categories[term] = flatten_groups(groups)
    result = optimize_basket(categories, budget)
    return basket_result_payload(result, budget, categories)
