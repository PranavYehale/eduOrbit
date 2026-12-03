# Architecture

```mermaid
flowchart LR
  B[Browser<br/>Next.js app] -- "same-origin /api/* (rewrite)" --> W[Next.js server<br/>apps/web]
  W -- proxy --> A[NestJS API<br/>apps/api]
  A -- Drizzle / pg --> P[(PostgreSQL)]
  A -- StorageDriver --> S[(Local disk or<br/>S3-compatible bucket)]
  K[Worker<br/>dist/worker.js] --> P
  K -- SMTP / log --> M[Email]
  A -. optional INSTREAM .-> C[ClamAV]
```

## Key decisions

| Decision | Why |
|---|---|
| **Modular monolith** (one NestJS app, a module per domain) | Simple to run on a college server; module boundaries allow later extraction |
| **Same-origin API proxy** (Next rewrites `/api/*`) | Session cookies stay first-party with `SameSite=Lax`; no CORS in the browser |
| **Opaque server-side sessions** (SHA-256 hashed token in DB, httpOnly cookie) | Instant revocation (logout, password change, deactivation). JWTs would need a deny-list for the same. |
| **Double-submit CSRF token** (`eo_csrf` cookie → `X-CSRF-Token` header, compared to the session's token) | Defence in depth on top of SameSite |
| **Zod schemas shared** by API and web | One source of truth for validation and error messages |
| **Drizzle ORM** instead of Prisma | Prisma's engine binaries were blocked in the build environment (`binaries.prisma.sh` → 403), so migrations couldn't run or be tested. Drizzle needs no native binaries, generates plain SQL migrations (`apps/api/drizzle`) and works on Windows. |
| **PostgreSQL outbox + polling worker** instead of Redis/BullMQ | Fewer moving parts for the MVP. Emails are written in the same transaction as the action that caused them, and delivered with retries. An advisory lock prevents duplicate runs across replicas. Add BullMQ when you need high-volume fan-out or scheduled jobs per user. |
| **Pure calculation engine in `packages/shared`** | Unit-testable and deterministic, with a calculation version string stored in every finalised snapshot |
| **Course-scoped authorization service** (`AccessService`) | Every course-level read or write passes through one function that derives owner / instructor / evaluator / learner / overseer flags |
| **Evaluation state machine with append-only `grade_history`** | Grade changes can always be traced (who, when, from → to, reason) |
| **Immutable final submission attempts** | Resubmission creates a new attempt; earlier attempts and their evaluations are kept |

## Request lifecycle

1. `ThrottlerGuard`: global and per-route rate limits.
2. `AuthGuard`: resolve the session → load roles and permissions → CSRF check on non-GET requests → `@RequirePermissions` check.
3. Controller: Zod validation (`ZodPipe`) → 400 with `fieldErrors`.
4. Service: `AccessService` for course scope, then a transaction for multi-row writes, plus an audit row in the same transaction.
5. `AllExceptionsFilter`: uniform error envelope. Postgres errors are mapped (unique → 409, foreign key → 409, invalid UUID → 400). Stack traces are never sent to clients.

## Frontend structure

- `app/(auth)`: public pages. `app/(app)`: authenticated shell (role-based sidebar, notifications, account menu).
- **One shared course area** at `/courses/[id]/*`. The tabs shown depend on the caller's access flags (learner vs staff vs administrator). This replaces separate `/student/courses/...` and `/faculty/courses/...` trees and avoids duplicated pages. Portal-specific lists live under `/student`, `/faculty`, `/evaluator` and `/admin`.
- Server state lives in TanStack Query. Academic data is never held in `localStorage`.
- Design system: Plus Jakarta Sans; tokens in `tailwind.config.ts` (ink #1E1B4B, indigo #3730A3, violet #7C3AED, amber #F59E0B). The distinctive element is the **orbit progress ring** (an amber "satellite" at the leading edge), always paired with a text percentage.

## Performance notes

- Lists are paginated on the server (`page`, `pageSize` ≤ 100) with indexed filters.
- Hot paths are indexed: enrollments (user, status), submissions (evaluator, status), evaluations (status), notifications (user, read, created), audit (entity, actor, created).
- Downloads stream from storage. Uploads are buffered in memory up to the per-route limit (≤ 200 MB). For very large media, add direct-to-S3 presigned uploads.
- Known N+1 hotspots that are acceptable at college scale: roster progress (4 queries per student, ≤ 100 per page) and the at-risk report. Both are candidates for a materialised view if a course has more than 500 students.
