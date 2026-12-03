# Testing

## Suites

| Suite | Location | Runs against | Command |
|---|---|---|---|
| Unit (33) | `apps/api/src/rules.spec.ts` | pure functions: deadlines/attempts, late penalty, IA calculation, auto-grader, validation, CSV, upload validation | `pnpm --filter @eduorbit/api test:unit` |
| API integration: workflows (29) | `apps/api/test/workflows.e2e-spec.ts` | real NestJS app + real PostgreSQL (`eduorbit_test`, recreated per file) | `pnpm test:e2e` |
| API integration: modules (33) | `apps/api/test/modules.e2e-spec.ts` | same | `pnpm test:e2e` |
| Browser E2E (4) | `apps/web/e2e/workflows.spec.ts` | running web + API on the reset dev DB, Chromium (desktop + Pixel 7) | `pnpm test:ui` |

## Results from the last run in the build environment (14 Oct 2026)

```
API:     Test Suites: 3 passed, 3 total
         Tests:       95 passed, 95 total
Browser: 4 passed (desktop: workflows A, B, D; mobile: navigation & no horizontal overflow)
Web:     next build — compiled successfully, 49 routes
```

## Required workflows

| Workflow | Covered by |
|---|---|
| A. Student submission: login → course → assignment → upload/answer → submit → receipt → faculty sees it | API `Workflow A` + browser `Workflow A` |
| B. Faculty grading: open → evaluate with rubric → save → publish → student sees marks → gradebook → audit/grade history | API `Workflow B` + browser `Workflow B` |
| C. Internal assessment: configure scheme → enter/publish marks → weighted calculation → finalise → HOD approve → export (CSV matches) → lock | API `Workflow C` |
| D. Access control: other student's submission, modifying marks, evaluator on an unassigned course | API `Workflow D` + browser `Workflow D` |

Also covered:

- lockout, password reset, password change
- join codes (expired/revoked), open and approval enrollment, bulk enrollment
- content release and download controls
- late policy (block and penalty), return and resubmit, structural-edit lock
- auto-graded question sets, quizzes (autosave, result release, auto-submit sweep)
- moderation, announcements and notifications, calendar privacy, attendance
- discussion moderation (and that HTML is not executed), reviews, certificates (eligibility, PDF, verification, revocation)
- dashboards, reports, CSV import dry run, deactivation, worker idempotence

Integration tests caught a real bug during development: `z.coerce.date()` inside a union turned `null` into 1 Jan 1970, which wrongly triggered the "hard close before due date" check. It was fixed in `packages/shared/src/schemas.ts`.

## Running locally

```bash
createdb -O eduorbit eduorbit_test           # once (or set TEST_DATABASE_URL)
pnpm test                                     # builds shared, runs unit + integration
pnpm --filter @eduorbit/api db:reset && pnpm dev   # then, in another terminal:
pnpm --filter @eduorbit/web exec playwright install chromium   # once
pnpm test:ui
```

## Not yet tested automatically

- the S3 driver, SMTP delivery and ClamAV (each needs an external service)
- Docker builds
- load and performance testing
- a full automated accessibility audit (the UI was designed and spot-checked for keyboard use, labels and contrast; run axe or Lighthouse before release)
