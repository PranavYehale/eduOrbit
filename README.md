# EduOrbit

**One Connected Campus. Every Learning Journey.**

EduOrbit is a learning management system for colleges and universities in India, designed around the academic workflows of Savitribai Phule Pune University (SPPU)-affiliated colleges. It connects students, faculty, course owners, evaluators, HODs and administrators through courses, learning materials, assignments, evaluation, configurable internal assessment, quizzes, progress tracking and reporting.

> EduOrbit is an independent product. It is **not** an official SPPU system and does not connect to any university portal. Internal-assessment rules are configurable per program, not hard-coded. "EduOrbit" is a working name; check domain and trademark availability before commercial use. The name is configurable (`NEXT_PUBLIC_BRAND_NAME`, `BRAND_NAME`).

## What works today

| Area | Status |
|---|---|
| Authentication | Argon2id passwords, httpOnly session cookies, CSRF tokens, rate limiting, account lockout, password reset by email token, session list and revoke |
| Roles & permissions | Super admin, college admin, HOD, faculty, evaluator, student, plus per-course owner / instructor / evaluator roles. Every check is enforced by the API. |
| Academic structure | Departments, programs, academic years, semesters (with marks lock), divisions, batches |
| Users | CRUD, roles, deactivation (revokes sessions), CSV import with dry run, password-reset emails |
| Courses | Subject definitions plus semester offerings; publish/archive; copy to a new semester; staff management; join codes with expiry; open / approval / code-only enrollment; catalog; bulk enrollment; roster |
| Content | Units, materials (file, video, link, note), release dates, required or optional, download control, drag-and-drop ordering with keyboard alternatives, completion tracking |
| Files | Upload validation (extension allowlist plus content check), SHA-256, private storage, signed expiring URLs, abandoned-upload cleanup. Optional ClamAV scanning. |
| Assignments | 8 assignment kinds and 9 question types, rubrics, schedules, grace periods, late policies (block, allow, or allow with penalty), hard close, attempts, drafts, receipts with content fingerprint, versioned attempts, return for revision |
| Evaluation | Rubric, per-question or overall marks; draft, submit, moderate, publish and reopen, with append-only grade history; evaluator assignment; marks CSV; all files as a ZIP |
| Internal assessment | Versioned schemes (average / best-N / sum aggregation), manual marks (e.g. offline unit tests), transparent per-student calculation, finalise, HOD approval, semester lock, Excel and CSV export |
| Quizzes | Timed, server-tracked attempts, shuffling, autosave, auto-submit, negative marking, result release, tab-switch signal (informational only) |
| Communication | Course and institution announcements, in-app notifications plus email outbox, calendar (month and agenda views), lectures and webinars with attendance, discussions with moderation, course reviews |
| Certificates | Configurable completion and score thresholds, PDF with QR code, public verification page, revoke and reissue |
| Dashboards & reports | Student, faculty, evaluator, admin and HOD dashboards from live data; course performance report; at-risk students; audit log viewer |
| Background worker | Email delivery with retry, deadline reminders, quiz auto-submit sweep, upload cleanup |

What is **not** built yet is listed under [Known limitations](#known-limitations).

## Tech stack

- **Monorepo:** pnpm workspaces
  - `apps/api`: NestJS 10, Drizzle ORM, PostgreSQL 16
  - `apps/web`: Next.js 15 (App Router), React 19, Tailwind CSS, TanStack Query
  - `packages/shared`: Zod schemas, the marks-calculation engine and the auto-grader, used by both apps
- **Database:** PostgreSQL with versioned SQL migrations in `apps/api/drizzle/`
- **Storage:** local disk (development) or an S3-compatible bucket (production), always behind signed URLs
- **Tests:** Jest (unit tests, plus API integration tests against a real PostgreSQL database) and Playwright (browser)

> **Why Drizzle instead of Prisma?** This project was built in an environment where Prisma's engine binaries could not be downloaded (`binaries.prisma.sh` was blocked). Drizzle gives the same type-safe schema and versioned SQL migrations without native binaries, and it installs cleanly on Windows. See `docs/architecture.md`.

> **Why no Redis or BullMQ?** The MVP's background work (emails, reminders, sweeps) runs from a PostgreSQL-backed outbox and a worker guarded by an advisory lock. This avoids running another service. `docs/architecture.md` explains when to add a queue.

## Quick start (Windows, macOS or Linux)

Prerequisites: **Node.js 20 or 22**, **pnpm 10** (`npm i -g pnpm` or `corepack enable`), and **PostgreSQL 16** (installed locally, or via Docker Desktop).

```powershell
# 1. Install dependencies
pnpm install

# 2. Start PostgreSQL (skip if you already have one running)
docker compose up -d db

# 3. Configure environment
copy .env.example apps\api\.env            # macOS/Linux: cp .env.example apps/api/.env
copy apps\web\.env.local.example apps\web\.env.local
#    Edit apps/api/.env and set APP_SECRET to a long random string:
#    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 4. Build shared code, create tables and load demo data
pnpm --filter @eduorbit/shared build
pnpm db:migrate
pnpm db:seed

# 5. Run API (port 4000) and web (port 3000)
pnpm dev
```

Open <http://localhost:3000>. API docs (Swagger) are at <http://localhost:4000/api/docs>.

To run the background worker as well (emails are printed to its console in development), use a second terminal:

```powershell
pnpm --filter @eduorbit/api build
pnpm --filter @eduorbit/api worker
```

To reset the demo database at any time (development only): `pnpm --filter @eduorbit/api db:reset`.

### Demo accounts (local development only)

All demo accounts use the password **`EduOrbit@2026`**. Every name, email and number in them is fictional.

| Role | Email |
|---|---|
| Student | `student@demo.eduorbit.local` (11 more students: `firstname.lastname@demo.eduorbit.local`) |
| Faculty / course owner | `faculty@demo.eduorbit.local`, `faculty2@demo.eduorbit.local` |
| Evaluator (external examiner) | `evaluator@demo.eduorbit.local` |
| HOD (Computer Engineering) | `hod.comp@demo.eduorbit.local` |
| College admin | `admin@demo.eduorbit.local` |
| Super admin | `superadmin@eduorbit.local` |

The seed refuses to insert demo data when `NODE_ENV=production`, unless `SEED_DEMO=force` is set. It always creates roles and permissions.

### Full stack in Docker

```bash
APP_SECRET=$(openssl rand -hex 32) docker compose up --build
```

> The Dockerfiles and compose file are written to work, but they were **not built** in the environment this project was developed in (no Docker daemon was available). Build them once on your machine before relying on them.

## Tests

```bash
# API: 33 unit tests + 62 integration tests against a real PostgreSQL database (eduorbit_test)
createdb eduorbit_test     # once; or set TEST_DATABASE_URL
pnpm test

# Browser end-to-end (API and web must be running on a freshly reset database)
pnpm --filter @eduorbit/api db:reset
pnpm --filter @eduorbit/web exec playwright install chromium   # once
pnpm test:ui
```

The latest results are recorded in `docs/testing.md`.

## Project layout

```
apps/
  api/                NestJS API
    src/<module>/     auth, users, academic, courses, content, files, assignments,
                      assessment, quizzes, activities, reports, notifications, progress
    src/db/           schema.ts (Drizzle), migrate.ts, seed.ts, reset.ts
    drizzle/          versioned SQL migrations
    test/             API integration tests (supertest + real DB)
  web/                Next.js app
    app/(auth)/       sign-in, password reset
    app/(app)/        authenticated portals (student, faculty, evaluator, admin, shared course area)
    components/       UI kit, course, assessment and communication components
    e2e/              Playwright tests
packages/shared/      Zod schemas, roles and permissions, marks-calculation engine, auto-grader
docs/                 design and operations documentation
```

## Documentation

- [Reference screen audit](docs/reference-screen-audit.md): screenshot inventory and mapping to EduOrbit
- [Requirements](docs/requirements.md)
- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md) (with ER diagram)
- [API reference](docs/api-reference.md)
- [Roles & permissions](docs/roles-and-permissions.md)
- [Assessment engine](docs/assessment-engine.md)
- [Security](docs/security.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Progress checklist](docs/progress.md): what is done and what comes next

## Known limitations

These are stated plainly so nobody assumes they work:

- **Programming assignments:** code can be uploaded and evaluated manually. **Automatic code execution is not implemented**, because it needs an isolated sandbox. See `docs/security.md`.
- **SMTP email** uses nodemailer but has not been tested against a live mail server. The default `EMAIL_DRIVER=log` prints emails to the worker log.
- **S3 storage driver** is written against the AWS SDK v3 but has not been integration-tested. Local disk storage is fully tested.
- **ClamAV scanning** is optional. Without `CLAMAV_HOST`, uploads are recorded as `SKIPPED`, never as "clean".
- **Not built yet:**
  - MFA, SSO (Google / Microsoft) and email-verification flows
  - group submissions (the flag exists, but there is no group model)
  - a reusable question bank (questions are authored per quiz or assignment)
  - jobs / career and surveys modules
  - attendance and timetable modules beyond session attendance
  - printable PDF marks reports (Excel and CSV are available)
  - SMS, WhatsApp and push notifications
- **Docker images and the CI workflow** are provided but were not run in the build environment.
- **Live classes:** EduOrbit links to an external meeting provider. It does not host video.

## License

Proprietary. All rights reserved by the project owner.
