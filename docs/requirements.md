# Requirements

This document summarises the requirements EduOrbit was built against and where each is implemented. The full original brief is the project prompt. Status values: **Done**, **Partial**, **Planned**.

## Functional requirements

| ID | Requirement | Status | Where |
|---|---|---|---|
| F1 | Sign in with email or institutional ID, sign out, password reset with expiring single-use token | Done | `auth` module, `/login`, `/forgot-password`, `/reset-password` |
| F2 | Role-based access enforced on the API (7 roles + per-course roles) | Done | `common/auth.guard.ts`, `common/access.service.ts` |
| F3 | Profile management with privacy (students can't change academic identifiers) | Done | `PATCH /auth/profile`, `/profile` |
| F4 | Academic structure: departments, programs, years, semesters, divisions, batches | Done | `academic` module, `/admin/academic` |
| F5 | User administration and CSV import | Done | `users` module, `/admin/users` |
| F6 | Courses (reusable) and offerings (per semester); publish/archive/clone | Done | `courses` module |
| F7 | Enrollment: join codes with expiry, open / approval catalog, admin bulk enrollment, statuses | Done | `courses` module, `/catalog`, Students tab |
| F8 | Content: units, materials (file/video/link/note), release dates, ordering, completion | Done | `content` module |
| F9 | Secure file storage with signed URLs and upload validation | Done (S3 untested) | `files` module |
| F10 | Assignment builder: kinds, questions, rubric, schedule, late policy, attempts, evaluator, component | Done | `assignments` module, `/assignments/new` |
| F11 | Student submission: files and/or text, drafts, receipt, history, resubmission | Done | `SubmissionsService`, `/assignments/[id]` |
| F12 | Evaluation dashboard, rubric grading, drafts, moderation, publication, reopen with history | Done | `EvaluationsService`, `/assignments/[id]/submissions`, `/submissions/[id]` |
| F13 | Evaluators see only assigned submissions | Done | `EvaluationsService.ctx` / `listForAssignment` |
| F14 | Configurable, versioned internal assessment schemes; weighted calculation; finalise, approve, lock; export | Done | `assessment` module, `packages/shared/src/assessment.ts` |
| F15 | Gradebook | Done | Gradebook tab |
| F16 | Quizzes: timer, autosave, shuffling, auto-grading, negative marking, result release | Done | `quizzes` module |
| F17 | Question bank shared across quizzes | Planned | Questions are currently authored per quiz or assignment |
| F18 | Progress tracking (activity completion separate from marks) | Done | `progress` module |
| F19 | Calendar (month and agenda views), personal reminders | Done | `/calendar` |
| F20 | Lectures and webinars with attendance | Done | Sessions tab |
| F21 | Announcements and notifications (in-app plus email outbox) | Done (SMTP untested) | `activities`, `notifications`, worker |
| F22 | Discussions with moderation | Done | `/discussions` |
| F23 | Reviews | Done | Reviews tab |
| F24 | Certificates with configurable eligibility, PDF, QR and verification | Done | Certificate tab, `/verify/[serial]` |
| F25 | Dashboards and reports from live data; CSV / Excel exports | Done | `reports` module |
| F26 | Printable PDF marks report | Planned | Excel and CSV available |
| F27 | Programming assignments with sandboxed auto-evaluation | Partial | Upload and manual evaluation only. No code execution. |
| F28 | Group submissions | Planned | Flag exists; group model not built |
| F29 | Jobs / career, surveys | Planned | Not built |
| F30 | MFA, SSO, email verification | Planned | Not built |

## Non-functional requirements

| Area | Target | Notes |
|---|---|---|
| Security | OWASP-style controls | See `security.md` |
| Accessibility | WCAG 2.2 AA where feasible | Labels, focus rings, keyboard-reorderable lists, status in text and colour, reduced motion, skip link, screen-reader tables for charts |
| Responsiveness | 360 px phones to desktop | Phone layout checked by a Playwright test (no horizontal overflow) |
| Time zone | Asia/Kolkata default | Timestamps stored in UTC (`timestamptz`), displayed in IST; institution time zone is configurable |
| Data integrity | Transactions, row locks, unique constraints | Submissions use `SELECT … FOR UPDATE`; quiz start uses an advisory lock |
| Auditability | Append-only audit log and grade history | No update or delete endpoints exist for either |
| Performance | Server-side pagination, indexed queries | See `architecture.md` |

## Documented assumptions

1. One deployment serves one institution. The schema is multi-institution-ready: every user, course and scheme is scoped by `institution_id`.
2. A user can hold several global roles (for example HOD + Faculty). Course permissions come from per-offering staff roles.
3. "Late" means after the due time plus the grace period. Hard close is optional.
4. Returning work for revision always grants one more attempt, even when the attempt limit has been reached.
5. Missing work counts as zero in AVERAGE and SUM components. BEST_N naturally drops it.
6. Only **published** marks feed internal assessment, certificates and student-facing views.
7. Certificate score % = published marks ÷ maximum, across required published assignments.
