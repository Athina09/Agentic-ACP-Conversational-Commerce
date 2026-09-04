"""FastAPI entrypoint: POST /chat, GET /health, GET /discover."""

from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from discovery_service import flatten_groups, remember_groups, universal_search_grouped
from gemini_agent import handle_chat
from models import ChatRequest, ChatResponse, DiscoverResponse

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
