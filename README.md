# ACP Shopping Agent

Conversational commerce demo built with Next.js 14 (App Router), TypeScript, Tailwind, and shadcn/ui. Day 1 covers the project shell and in-memory catalogue; chat and checkout land on Day 2–3.

## Getting started

```bash
cd acp-shopping-agent
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Leave `XAI_API_KEY` and `STRIPE_SECRET_KEY` empty until Day 2–3. Chat uses Grok (xAI); paste a key in Settings or set `XAI_API_KEY` in `.env.local`.

```bash
npm run build   # production build
npm start       # serve the production build
```

## Cosmetics Room — skin scan

The **Skin analysis** tab of `/cosmetics-room` runs on the vendored [`services/skin-scan`](services/skin-scan)
service (FastAPI + OpenCV + MediaPipe, no API key) — 7 on-device metrics with heatmap overlays.
Foundation & jewelry recommendations still use Perplexity (`PERPLEXITY_API_KEY`).

```bash
# easiest: the helper script (uses uv to get a clean Python 3.12 + deps, then runs it)
./services/skin-scan/run.sh           # -> http://localhost:8000

# or with Docker
docker compose up skin-scan           # -> http://localhost:8000
```

The Next app finds it via `SKIN_SCAN_URL` (default `http://localhost:8000`) and the Cosmetics Room's
status banner clears once `/health` responds. `docker compose --profile full up` brings up the web app
and the scanner together.

> The system `pip` is currently broken on this macOS build (a `truststore` crash on the OS version
> string), so `run.sh` uses [`uv`](https://astral.sh/uv) — `curl -LsSf https://astral.sh/uv/install.sh | sh`.

## Deploy on Vercel

Import the `acp-shopping-agent` directory (or this repo) on [Vercel](https://vercel.com/new). Add the env vars from `.env.example` in the project settings when those integrations are wired up.

## Intent Parsing & Product Discovery API

The discovery endpoint parses natural-language buyer queries into structured constraints and returns ranked candidate products from the catalogue.

### Endpoint

`POST /api/discover`

**Request Body:**

```json
{
  "utterance": "I need waterproof shoes for an outdoor trek under 3500 rupees fast delivery"
}
```

**Response:**

```json
{
  "constraints": {
    "category": "footwear",
    "maxPrice": 3500,
    "occasion": "trek",
    "useCase": "outdoor footwear",
    "maxDeliveryDays": 3,
    "compatibility": ["waterproof"],
    "rawUtterance": "I need waterproof shoes for an outdoor trek under 3500 rupees fast delivery"
  },
  "candidates": [
    {
      "product": {
        "id": "p-hiking-shoes",
        "name": "TrailGrip Hiking Shoes",
        "category": "footwear",
        "price": 3299,
        "stock": 14,
        "delivery_days": 5
      },
      "score": 125,
      "reasoning": "TrailGrip Hiking Shoes: Matches category 'footwear', Ideal for trek, Features waterproof, Priced within budget at ₹3299.",
      "tradeoff": "Delivery takes 5 days (longer than 3 days target); Low stock (14 items remaining)"
    }
  ]
}
```

### Testing with curl

```bash
# Test intent parsing and candidate ranking for formal interview shoes:
curl -X POST http://localhost:3000/api/discover \
  -H "Content-Type: application/json" \
  -d '{"utterance": "I need formal shoes for a job interview under 3000"}'
```

## Universal Commerce Protocol (UCP)

This app implements the [UCP](https://github.com/universal-commerce-protocol/ucp) REST checkout capability ([spec](https://ucp.dev/2026-04-08/specification/checkout-rest/)). Agents discover the store, then create and complete checkout sessions against the catalogue.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/.well-known/ucp` | Business profile (discovery) |
| GET | `/api/ucp/catalog` | Catalogue as UCP items (price in paise) |
| POST | `/api/ucp/checkout-sessions` | Create checkout |
| GET | `/api/ucp/checkout-sessions/{id}` | Read checkout |
| PUT | `/api/ucp/checkout-sessions/{id}` | Replace items / buyer |
| POST | `/api/ucp/checkout-sessions/{id}/complete` | Place order (mocked payment) |
| POST | `/api/ucp/checkout-sessions/{id}/cancel` | Cancel session |

```bash
# 1. Discover the merchant
curl http://localhost:3000/.well-known/ucp

# 2. Create a checkout (status will be incomplete until buyer.email is set)
curl -X POST http://localhost:3000/api/ucp/checkout-sessions \
  -H "Content-Type: application/json" \
  -H 'UCP-Agent: profile="https://agent.example/profile"' \
  -d '{"line_items":[{"item":{"id":"p-oxford-black"},"quantity":1}]}'

# 3. Add buyer email so the session becomes ready_for_complete
curl -X PUT http://localhost:3000/api/ucp/checkout-sessions/chk_REPLACE_ME \
  -H "Content-Type: application/json" \
  -d '{"buyer":{"email":"jane@example.com","first_name":"Jane","last_name":"Doe"},"line_items":[{"item":{"id":"p-oxford-black"},"quantity":1}]}'

# 4. Complete (demo — no real charge)
curl -X POST http://localhost:3000/api/ucp/checkout-sessions/chk_REPLACE_ME/complete
```

Prices in UCP responses are **INR minor units** (paise). ₹3,499 is `349900`. Payment is mocked (`dev.ucp.mock_payment`). Sessions live in memory and reset when the server restarts.

