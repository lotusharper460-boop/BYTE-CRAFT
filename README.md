# Byte Craft CBT

A strictly computer-based-testing platform for **Byte Craft**, an
embedded-systems training organisation. Administrators author questions,
moderate exam papers, schedule sittings and invigilate; candidates sit exams
online or in the hall and get released results with appeals.

This repository is a conversion of the original LASUSTECH university CBT
monorepo: two roles only (**Administrator** and **Student**), no live video
streaming, and a training-organisation structure (tracks → modules →
programmes → courses).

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

- Question bank with versioning, bulk import (CSV + AI-assisted media import)
- Moderation workflow, exam authoring, scheduling/sittings, access codes
- Scoring with grade bands, results, result slips, appeals
- Text-based proctoring: heartbeat, tab-switch flags, interventions,
  broadcasts, incidents (live camera streaming was **removed**)
- Audit log, reports, support desk, academic sessions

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
| Administrator | `admin@bytecraft.example` | course lead of all courses |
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
