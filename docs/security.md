# Security

| Control | Implementation |
|---|---|
| Password storage | Argon2id (19 MiB memory, t=2). Policy: ≥ 8 characters with a letter and a digit (shared Zod schema). |
| Sessions | Opaque 256-bit token in an httpOnly, SameSite=Lax cookie (`Secure` when `COOKIE_SECURE=true`). Only the SHA-256 hash is stored. 12 h TTL (`SESSION_TTL_HOURS`). Revoked on logout, password change/reset (all other sessions), deactivation and role change. Users can list and revoke their own sessions. |
| CSRF | Per-session token. Readable cookie `eo_csrf` must be echoed in `X-CSRF-Token` on every non-GET request (constant-time compare). |
| Brute force | Global rate limit 600 requests/min/IP. Login 10/min, forgot-password 5/min, uploads 60/min, join code 10/min. Account locks for 15 min after 5 consecutive failures. Login errors are generic, and a dummy hash comparison runs for unknown users so timing doesn't reveal which accounts exist. |
| Password reset | 256-bit random token, stored hashed, valid 30 min, single use. All outstanding tokens are invalidated on use. Responses are identical whether or not the account exists. |
| Authorization | Global `AuthGuard` plus permission decorators, plus course-scoped `AccessService` in every service. Unknown or unrelated resources return 404. |
| Input validation | Zod on every body and query (`ZodPipe`). Unknown keys are stripped. UUID path params are validated. |
| SQL injection | Drizzle query builder / parameterised `sql` template tags only. LIKE wildcards in user search are escaped. |
| XSS | React escapes output. User text is rendered as text (`whitespace-pre-wrap`), never as HTML. Discussion links get `rel="nofollow ugc noopener"`. Helmet sets security headers; Next adds `X-Frame-Options: DENY`, `nosniff` and a referrer policy. |
| File uploads | Extension allowlist per context (assignment-specific for submissions). **Magic-byte content check** (a PDF must really be a PDF; text/code files must not be binary; executables are rejected). Per-context size limits. Display names are sanitised; storage keys are random UUIDs, never user input. SHA-256 is recorded. Optional ClamAV INSTREAM scan, with the result recorded (`SKIPPED` when not configured). Uploads never attached to anything are deleted after 24 h. |
| File downloads | Authorization is checked when a URL is issued (`GET /files/:id/url`). It returns a 5-minute HMAC-signed URL (or an S3 presigned URL). Served with `nosniff`, `Content-Disposition`, a restrictive CSP sandbox, and inline only for safe types. Instructors can disable downloads (preview only — note this is a deterrent, not DRM). |
| Answer keys | Never serialised to students. Only staff who can manage the course receive `correct`. Quiz answer keys are revealed only after results are released. |
| Marks integrity | Students have no write path to evaluations. Every change writes `grade_history` and `audit_logs` in the same transaction. Published marks can be reopened only by the owner or an admin, with a reason. Semester lock blocks all mark changes. |
| Audit log | Append-only table (no update/delete endpoints). Records actor, action, entity, before/after and IP. Secrets (password hashes, tokens, answer keys) are redacted. |
| Secrets | Environment variables only. `.env.example` contains placeholders. In production the app refuses to start if `APP_SECRET` is shorter than 32 characters. |
| Errors | Uniform envelope with `requestId`. Stack traces and SQL are logged server-side, never returned to clients. |
| Privacy | Students are shown classmates' names only where needed (reviews show first name + initial). Phone numbers are visible only to the user and admins. The public certificate page shows only what is printed on the certificate. Demo data is fictional. |
| Quiz integrity | The timer is enforced on the server (deadline stored per attempt; answers rejected after deadline + 30 s; expired attempts auto-submitted). Tab-switch counts are recorded as **informational signals only**. EduOrbit does not claim to prevent cheating. |

## Programming assignments: why code is not executed

Running student code needs an isolated sandbox: a separate container or microVM with CPU, memory and time limits, no network, no secrets, and a read-only filesystem. That sandbox was **not** built, so EduOrbit accepts code as files or text for manual evaluation and **never executes it**. A future runner should live in a separate service (for example Judge0 or a Firecracker/gVisor worker) that talks to the API through a queue.

## Production checklist

- `NODE_ENV=production`, `COOKIE_SECURE=true`, TLS terminated at a reverse proxy, `APP_URL` set to the HTTPS origin
- Long random `APP_SECRET` (rotating it invalidates outstanding signed file URLs)
- PostgreSQL user with least privilege; automated backups (see `deployment.md`)
- `STORAGE_DRIVER=s3` with a **private** bucket, encryption at rest, versioning on
- ClamAV enabled (`CLAMAV_HOST`)
- SMTP configured and tested, with SPF/DKIM on the sending domain
- Rate limits reviewed for your traffic. Behind a proxy, `trust proxy` is set to 1 — adjust it if there are more hops.
- Data-retention policy agreed with the college. Audit logs and submissions are kept indefinitely by default.
