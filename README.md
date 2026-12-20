# Byte Craft

**A quiz and assessment platform for learning groups.**

Author questions, schedule quiz windows, monitor sittings with lightweight text-based signals, and release results—all from one place.

[Live Demo](https://bytecraft-kappa.vercel.app) · [Report a Bug](https://github.com/lotusharper460-boop/BYTE-CRAFT/issues/new) · [Request a Feature](https://github.com/lotusharper460-boop/BYTE-CRAFT/issues/new)

<p align="center">
  <img src="frontend/public/bytecraft-logo.png" alt="Byte Craft logo" width="280" />
</p>

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Roles](#roles)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [Configuration](#configuration)
- [Demo Accounts](#demo-accounts)
- [Database Migrations](#database-migrations)
- [Security Notes](#security-notes)
- [Contributing](#contributing)
- [License](#license)

## Overview

Byte Craft is built for learning groups such as study circles, training cohorts, and bootcamps. It brings question authoring, timed quiz delivery, result release, and appeals into one role-aware workflow. It is an assessment platform, not a school management system.

### Design principles

- **Two roles:** Administrator and Student.
- **Flexible question creation:** Author questions in the question bank or import material from supported files. The import pipeline can use optional AI providers to help extract questions; imported content is reviewed in the bank like other questions.
- **Lightweight integrity monitoring:** Heartbeats, tab-switch flags, administrator interventions, and broadcasts. There is no live video or camera streaming.
- **Network-required assessments:** The PWA provides an offline notice, but does not cache authentication, quiz data, or answer submissions. Taking a quiz requires a live connection.

## Features

### For administrators

- **Question bank:** Create and version questions; import supported question material through background jobs.
- **Quiz authoring:** Schedule quizzes and sittings, and configure access codes.
- **Quiz controls:** Grant retakes, extend time, and open or close quizzes.
- **Scoring and results:** Configure grade bands, review results, and provide result slips.
- **Appeals:** Review and respond to student appeals.
- **Audit log and reports:** Review administrative activity and assessment outcomes.

### For students

- Take scheduled quizzes online, including access-code-protected quizzes.
- View released results and result slips.
- Submit appeals on results where enabled.

### Integrity monitoring (text-based)

- Heartbeat tracking during an attempt.
- Tab-switch signals and configured quiz responses to repeated switches.
- Administrator interventions and broadcast messages over realtime connections.

## Roles

| Role | Capabilities |
| --- | --- |
| **Administrator** | Manage questions, quizzes, controls, results, appeals, reports, and the audit log. |
| **Student** | Take quizzes, view released results, and submit appeals. |

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS |
| PWA | Web App Manifest, service worker, install prompt, offline fallback |
| API | Node.js, Express 5, TypeScript |
| Realtime | Socket.IO gateway |
| Background jobs | BullMQ worker with Redis |
| Database | PostgreSQL, Prisma ORM, schema and migrations |
| Question imports | CSV/XLSX/DOCX/PDF, text, and image inputs; optional Cloudflare AI, Gemini, or Ollama providers |
| Media | Local development storage or optional Cloudflare R2 |
| Tooling | pnpm workspaces, Docker Compose |

## Architecture

```mermaid
flowchart LR
    PWA[Next.js PWA] -->|REST| API[Express API]
    PWA -->|Socket.IO| RT[Realtime gateway]
    API --> DB[(PostgreSQL<br/>Neon or local Docker)]
    API -->|jobs and events| REDIS[(Redis)]
    REDIS -->|BullMQ jobs| WORKER[Background worker]
    REDIS -->|pub/sub| RT
    WORKER --> DB
```

```text
BYTE-CRAFT/
├── frontend/                    # Next.js application and PWA
└── backend/                     # pnpm workspace
    ├── apps/
    │   ├── api/                 # Express REST API               :3001
    │   ├── realtime/            # Socket.IO gateway              :3002
    │   └── worker/              # BullMQ question-import worker  :3003 health
    ├── packages/
    │   └── db/                  # Prisma schema, migrations, seed
    └── infra/docker-compose.yml # Local PostgreSQL and Redis
```

| Service | Port | Purpose |
| --- | ---: | --- |
| Frontend | 3000 | Web application |
| API | 3001 | REST API |
| Realtime | 3002 | Assessment events over Socket.IO |
| Worker | 3003 | Health endpoint; processes background jobs |

## Getting Started

### Prerequisites

- Node.js 20 or newer
- pnpm 10 or newer
- Docker Desktop (starts the local PostgreSQL 16 and Redis 7 services)

### 1. Set up the backend

```bash
cd backend
pnpm install
pnpm infra:up
```

Create `packages/db/.env` with the local owner/migration connection:

```env
DATABASE_URL="postgresql://cbt_user:cbt_password@localhost:5432/bytecraft_cbt?schema=public"
```

Copy the service environment templates:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/realtime/.env.example apps/realtime/.env
cp apps/worker/.env.example apps/worker/.env
```

Set a fresh `JWT_SECRET` in both `apps/api/.env` and `apps/realtime/.env`; the values must match. The API and realtime gateway also need `WEB_ORIGIN=http://localhost:3000`. Redis defaults to the local URL in the realtime and worker templates.

Generate the Prisma client and apply migrations:

```bash
pnpm db:generate
pnpm --filter @bytecraft/db exec prisma migrate deploy
```

For local demo data, first set a private `SEED_PASSWORD` in `packages/db/.env`, then seed a fresh, disposable local database:

```bash
pnpm --filter @bytecraft/db exec prisma db seed
```

The seed upserts current demo records and removes legacy demo roles/accounts. Do not run it against production or a database with data you need to preserve. Provision the least-privilege runtime database role after migrations:

```bash
node packages/db/scripts/provision-app-role.mjs
```

The script uses the owner URL from `packages/db/.env`, verifies the `cbt_app` role, and writes its generated runtime connection to the API and worker `.env` files. Keep all real `.env` files out of version control.

> **Password distinction:** the password embedded in `DATABASE_URL` is a PostgreSQL database credential. `SEED_PASSWORD` is the application login password assigned to local seeded users. They are separate credentials.

### 2. Start the backend services

Run these from `backend/`, each in its own terminal:

```bash
pnpm dev:api
```

```bash
pnpm dev:realtime
```

```bash
pnpm dev:worker
```

### 3. Start the frontend

In another terminal:

```bash
cd frontend
pnpm install
cp .env.example .env.local
```

Set these values in `frontend/.env.local` to use the local backend (the template enables mock mode by default):

```env
NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
NEXT_PUBLIC_REALTIME_URL=http://localhost:3002
NEXT_PUBLIC_MOCK=0
```

Then run:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Stop the local database and Redis containers with `pnpm infra:down` from `backend/`.

## Configuration

| File | Purpose |
| --- | --- |
| `backend/packages/db/.env` | Owner/migration `DATABASE_URL`; local `SEED_PASSWORD` when loading demo data |
| `backend/apps/api/.env` | Runtime `DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN`, and optional AI/media credentials |
| `backend/apps/realtime/.env` | Shared `JWT_SECRET`, `WEB_ORIGIN`, `PORT`, and `REDIS_URL` |
| `backend/apps/worker/.env` | Runtime `DATABASE_URL`, `REDIS_URL`, optional AI provider and media settings |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_REALTIME_URL`, and `NEXT_PUBLIC_MOCK` |

For production, use a migration/owner connection only for database migrations and provisioning. Run the API and worker with the least-privilege `cbt_app` runtime connection. Set `NEXT_PUBLIC_MOCK=0` and use the deployed API and realtime URLs in the frontend environment. Never commit provider credentials or database URLs.

## Demo Accounts

The local seed creates these development-only accounts:

| Role | Email |
| --- | --- |
| Administrator | `admin@bytecraft.example` |
| Student | `casey@bytecraft.example` |
| Student | `robin@bytecraft.example` |

Set your own `SEED_PASSWORD` before running the seed command. No public demo password is documented here. These accounts are for local development only; never seed them into production.

## Database Migrations

`backend/packages/db/prisma/migrations` is the source of truth for the database schema. Apply committed migrations with:

```bash
cd backend
pnpm --filter @bytecraft/db exec prisma migrate deploy
```

Migration `6_bytecraft_roles_structure` aligns the earlier schema with the two-role model, renames legacy structure fields, and removes webcam-proctoring requirements. Migration `7_email_only_users` removes candidate/staff identifiers and student-profile fields; current account sign-in uses email and password. Use `migrate deploy` to apply migrations; do not use `migrate dev` against a live database.

## Security Notes

- Use a fresh `JWT_SECRET` of at least 32 characters. The API and realtime gateway require the same secret and fail to start if it is missing or weak.
- Use the least-privilege `cbt_app` database role for the running API and worker; reserve the owner connection for migrations and provisioning.
- Keep database URLs, JWT secrets, AI keys, and storage credentials in local ignored environment files or deployment-provider settings.
- Seed only a fresh, disposable development database. Never use development accounts or passwords in production.
- Assessment attempts require a live connection. The PWA does not cache authentication, quiz content, or submissions for offline use.

## Contributing

Contributions and feedback are welcome. For bugs or feature ideas, [open an issue](https://github.com/lotusharper460-boop/BYTE-CRAFT/issues/new). For code contributions, fork the repository, create a focused branch, and open a pull request with a clear description of the change.

## License

No `LICENSE` file is currently included, so the repository has no explicit open-source license. Add a license file before redistributing or reusing this code under an open-source license.

---

Built by [lotusharper460-boop](https://github.com/lotusharper460-boop).
