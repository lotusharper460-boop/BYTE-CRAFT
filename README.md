# Byte Craft Quizzes

**Byte Craft** is a quiz platform for learning groups — not a school.
Administrators author questions, schedule quiz windows and control quizzes
(grant retakes, extend windows, open/close) from **Controls**; candidates take
quizzes online and get released results with appeals.

Two roles only (**Administrator** and **Student**), no live video streaming,
no academic sessions/tracks/departments, and no question file import —
questions are authored manually in the question bank.

## Repository layout

```
backend/   pnpm workspace
  apps/api        REST API (Express + Prisma)      :3001
  apps/realtime   Socket.IO gateway (invigilation) :3002
  apps/worker     BullMQ worker (question import, notifications)
  packages/db     Prisma schema, migrations, seed
frontend/  Next.js 16 app router                    :3000
```

## Features kept from the original platform

- Question bank with versioning and manual authoring (no file upload/import)
- Quiz authoring, scheduling/sittings, access codes
- Quiz Controls: grant retakes, extend windows, open/close quizzes
  (invigilation without the live stream)
- Scoring with grade bands, results, result slips, appeals
- Text-based proctoring signals: heartbeat, tab-switch flags, interventions,
  broadcasts (live camera streaming was **removed**)
- Audit log and reports

## Quick start

```bash
# 1. Backend
cd backend
pnpm install
cp apps/api/.env.example apps/api/.env        # set DATABASE_URL + JWT_SECRET
node packages/db/scripts/provision-app-role.mjs # optional: least-privilege role
pnpm --filter @bytecraft/db exec prisma migrate deploy
pnpm --filter @bytecraft/db exec prisma db seed   # password: SEED_PASSWORD or ChangeMe123!

# 2. Realtime + worker (separate shells)
pnpm --filter @bytecraft/api dev
pnpm --filter @bytecraft/realtime dev
pnpm --filter @bytecraft/worker dev

# 3. Frontend
cd ../frontend
pnpm install
cp .env.example .env.local
pnpm dev
```

Seeded accounts (password `ChangeMe123!` unless `SEED_PASSWORD` is set):

| Role          | Email                     | Notes                    |
| ------------- | ------------------------- | ------------------------ |
| Administrator | `admin@bytecraft.example` | platform administrator |
| Student       | `casey@bytecraft.example` | `CAND-0001`              |
| Student       | `robin@bytecraft.example` | `CAND-0002`              |

## Migrations

`backend/packages/db/prisma/migrations` is the source of truth. Migration
`6_bytecraft_roles_structure` performs the conversion renames (two-role model,
`colleges→tracks`, `departments→modules`, `candidate_code`, enum value renames,
drop of `sittings.require_webcam`). Apply with `prisma migrate deploy`; there
is no `migrate dev` diffing against a live database in this environment.

## Environment

- `backend/apps/api/.env.example` — API (DATABASE_URL, JWT_SECRET, WEB_ORIGIN)
- `backend/apps/realtime/.env.example` — realtime gateway
- `frontend/.env.example` — `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_REALTIME_URL`

`JWT_SECRET` must be a fresh ≥32-char value in every environment; the API and
the realtime gateway refuse to boot with a missing or leaked secret.
