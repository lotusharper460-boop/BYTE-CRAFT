# Byte Craft CBT — frontend

Next.js 16 (App Router) single-page client for the Byte Craft CBT platform.
All pages live under two role areas plus public exam flows:

- `(public)` — landing, login (admin/student), rules, support, public exam
  pages (`/exam/[slug]`, `/exam/[slug]/attempt`, results, reset)
- `(admin)` — `/admin/*` dashboard: question bank, exams, import, moderation,
  exam results, scheduling, live invigilation console (flags/interventions —
  no video), users, structure, reports, audit, appeals, incidents, support
- `(student)` — `/student/*` dashboard, exam runner, results

## Develop

```bash
pnpm install
cp .env.example .env.local
pnpm dev          # http://localhost:3000 (proxies to API via NEXT_PUBLIC_API_URL)
pnpm build        # production build (self-hosted fonts, no external fetches)
```

Realtime events (heartbeat, interventions, broadcasts) connect through
`lib/realtime.ts`; see `.env.example` for the two public env vars.
