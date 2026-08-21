# ACP Shopping Agent

Conversational commerce demo built with Next.js 14 (App Router), TypeScript, Tailwind, and shadcn/ui. Day 1 covers the project shell and in-memory catalogue; chat and checkout land on Day 2–3.

## Getting started

```bash
cd acp-shopping-agent
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Leave `OPENAI_API_KEY` and `STRIPE_SECRET_KEY` empty until Day 2–3.

```bash
npm run build   # production build
npm start       # serve the production build
```

## Deploy on Vercel

Import the `acp-shopping-agent` directory (or this repo) on [Vercel](https://vercel.com/new). Add the env vars from `.env.example` in the project settings when those integrations are wired up.
