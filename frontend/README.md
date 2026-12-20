# Byte Craft Quizzes — frontend

Next.js 16 (App Router) single-page client for the Byte Craft quiz platform.
All pages live under two role areas plus public quiz flows:

- `(public)` — landing, login (admin/student), rules, public quiz pages
  (`/quiz/[slug]`, `/quiz/[slug]/attempt`, results, reset)
- `(admin)` — `/admin/*` dashboard: question bank, quizzes, quiz results,
  scheduling, quiz controls (grant retakes / open-close / extend — no live
  stream), users, audit, settings, profile
- `(student)` — `/student/*` dashboard, quiz runner, results

## Develop

```bash
pnpm install
cp .env.example .env.local
pnpm dev          # http://localhost:3000 (proxies to API via NEXT_PUBLIC_API_URL)
pnpm build        # production build (self-hosted fonts, no external fetches)
```

Realtime events (heartbeat, interventions, broadcasts) connect through
`lib/realtime.ts`; see `.env.example` for the two public env vars.

## Progressive Web App

The app includes a web manifest, install icons, and a service worker. In
production, supported browsers offer an **Install Byte Craft** prompt; on iOS,
use Safari's **Share → Add to Home Screen**. The service worker caches only the
offline notice, app icons, and versioned Next.js static assets. It deliberately
does not cache API responses, authentication, quiz data, or answer submissions,
so attempting a CBT requires a live connection.
