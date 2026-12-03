# Progress checklist

Use this to resume work. When you say "continue", the next phase starts from the first unchecked item.

## Done

- [x] Phase 1: reference audit, requirements, architecture, ER design, design system
- [x] Phase 2: monorepo, TypeScript strict mode, migrations, auth (sessions, CSRF, lockout, reset), RBAC, app shell
- [x] Phase 3: academic structure, users plus CSV import, courses/offerings, staff, join codes, catalog, enrollment
- [x] Phase 4: units, materials, secure file storage, previews/downloads, release dates, completion tracking
- [x] Phase 5: assignment builder (kinds, questions, rubric, policies), submissions (drafts, receipts, versions, late rules, resubmission), staff dashboard, ZIP/CSV export
- [x] Phase 6: rubric evaluation, drafts, moderation, publish/reopen, grade history, student results, gradebook
- [x] Phase 7: versioned assessment schemes, manual marks, calculation engine, finalise/approve/lock, Excel/CSV export
- [x] Phase 8: quizzes (timer, autosave, shuffling, auto-grading, negative marks, result release, sweep)
- [x] Phase 9: announcements, notifications plus email outbox, calendar, lectures/webinars with attendance, discussions, reviews
- [x] Phase 10: progress dashboard, certificates (PDF, QR, verification), course performance report, admin/HOD dashboards, audit viewer
- [x] Phase 11 (partial): 95 API tests + 4 browser tests passing; production web build; Docker/CI files; documentation

## Next

- [ ] Build and smoke-test Docker images; run CI on GitHub
- [ ] Super-admin bootstrap command (create institution and first admin without the demo seed)
- [ ] Reusable question bank (topic and difficulty tags, random selection into quizzes)
- [ ] Printable PDF marks reports (course, student, department)
- [ ] Group assignments (group model, shared submission, per-member marks)
- [ ] Surveys module; jobs/career module (both appear in the reference sidebar)
- [ ] Email verification, MFA (TOTP), Google/Microsoft SSO
- [ ] S3, SMTP and ClamAV integration tests against real services (MinIO, MailHog, clamd in CI)
- [ ] Sandboxed code runner for programming assignments (separate service)
- [ ] Accessibility audit with axe; performance test with 2,000 students per course
- [ ] Timetable and attendance module beyond live sessions
