# Deployment

## Components

| Process | Command | Notes |
|---|---|---|
| API | `node dist/db/migrate.js && node dist/main.js` | Stateless; scale horizontally. Health check: `GET /api/v1/health`. |
| Worker | `node dist/worker.js` | Emails, reminders, quiz sweeps, upload cleanup. Safe to run more than one (advisory lock). |
| Web | `node apps/web/server.js` (Next standalone) | Set `API_INTERNAL_URL` to the API's internal address |
| PostgreSQL 16 | managed or self-hosted | |
| Object storage | S3-compatible private bucket | Or a persistent volume with `STORAGE_DRIVER=local` on a single host |

## Environment

See `.env.example`. Required in production:

- `DATABASE_URL`
- `APP_SECRET` (≥ 32 characters)
- `APP_URL`
- `COOKIE_SECURE=true`
- `STORAGE_DRIVER` (+ `S3_*` when using S3)
- `EMAIL_DRIVER=smtp` + `SMTP_*`

## Steps (single VM, Docker)

1. Install Docker and a TLS reverse proxy (Caddy or Nginx) that forwards `https://lms.college.edu` to `web:3000`. Only the web app needs to be public; it proxies `/api/*` to the API.
2. `cp .env.example .env` and fill in the production values.
3. `docker compose up -d --build`. The API container applies migrations on start.
4. First institution and super admin: run `SEED_DEMO=false pnpm --filter @eduorbit/api seed` (creates roles). Then insert the institution and the first super-admin user with a one-off script, or temporarily run the demo seed on a staging copy and adapt. A guided bootstrap command is on the roadmap.
5. Sign in as super admin → create a college admin → set up departments, programs, years and semesters → import users by CSV.

> The provided Dockerfiles and `docker-compose.yml` were not built in the original development environment. Build and smoke-test them before production.

## Database migrations

- Change `apps/api/src/db/schema.ts`, then run `pnpm db:generate` (creates a new SQL file in `apps/api/drizzle/`) and commit it.
- Deploy with `pnpm db:migrate` (or let the API container run it).
- CI runs `drizzle-kit check` to make sure the migrations match the schema.

## Backups

- Nightly `pg_dump -Fc` with 30-day retention and weekly off-site copies. Test a restore every term.
- Bucket versioning plus lifecycle rules for storage. Local storage: back up the `uploads` volume together with the database dump, since they must stay consistent.
- Before locking a semester's marks, take an extra snapshot.

## Monitoring

- Health check endpoint for uptime probes
- Structured Nest logs (stdout); ship them to your log platform
- Error responses carry a `requestId` that is also in the server log
- Watch: rows in `email_outbox` with status `FAILED`, 5xx rate, p95 latency, database connections (`DB_POOL_MAX`, default 10 per process)

## Windows development notes

- Install PostgreSQL 16 from postgresql.org, or use Docker Desktop: `docker compose up -d db`.
- Use PowerShell. All `pnpm` scripts are cross-platform. `copy` replaces `cp`.
- If `argon2` fails to install, make sure you are on Node 20 or 22 x64. Prebuilt binaries are used, so no compiler is needed.
