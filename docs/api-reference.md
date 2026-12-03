# API reference

Interactive OpenAPI documentation (Swagger UI) is served by the API at **`/api/docs`**; the raw spec is at `/api/docs-json`.

- Base path: `/api/v1`
- Auth: `POST /api/v1/auth/login` sets an httpOnly `eo_session` cookie and a readable `eo_csrf` cookie. Send `X-CSRF-Token: <eo_csrf>` on every non-GET request.
- Errors: `{ statusCode, error, message, fieldErrors?, requestId }`. Status codes: 400 validation, 401 not signed in, 403 forbidden / CSRF, 404 not found **or not visible to you**, 409 conflict / state rule, 429 rate limited.
- Pagination: `?page=1&pageSize=20&q=&sort=&order=asc` → `{ items, total, page, pageSize }`.

## Endpoints (161)

### academic

| Method | Path |
|---|---|
| DELETE | `/api/v1/academic/departments/{id}` |
| GET | `/api/v1/academic/institution` |
| GET | `/api/v1/academic/structure` |
| PATCH | `/api/v1/academic/academic-years/{id}` |
| PATCH | `/api/v1/academic/departments/{id}` |
| PATCH | `/api/v1/academic/institution` |
| PATCH | `/api/v1/academic/programs/{id}` |
| PATCH | `/api/v1/academic/semesters/{id}` |
| POST | `/api/v1/academic/academic-years` |
| POST | `/api/v1/academic/batches` |
| POST | `/api/v1/academic/departments` |
| POST | `/api/v1/academic/divisions` |
| POST | `/api/v1/academic/programs` |
| POST | `/api/v1/academic/semesters` |
| POST | `/api/v1/academic/semesters/{id}/marks-lock` |

### activities

| Method | Path |
|---|---|
| DELETE | `/api/v1/announcements/{id}` |
| DELETE | `/api/v1/calendar/events/{id}` |
| GET | `/api/v1/announcements` |
| GET | `/api/v1/calendar` |
| GET | `/api/v1/certificates/{id}/pdf` |
| GET | `/api/v1/discussions` |
| GET | `/api/v1/discussions/{id}` |
| GET | `/api/v1/me/certificates` |
| GET | `/api/v1/me/sessions` |
| GET | `/api/v1/offerings/{id}/certificate` |
| GET | `/api/v1/offerings/{id}/reviews` |
| GET | `/api/v1/offerings/{id}/sessions` |
| GET | `/api/v1/public/certificates/{serial}` |
| GET | `/api/v1/sessions/{id}/attendance` |
| PATCH | `/api/v1/announcements/{id}` |
| PATCH | `/api/v1/reviews/{id}` |
| PATCH | `/api/v1/sessions/{id}` |
| POST | `/api/v1/announcements` |
| POST | `/api/v1/calendar/events` |
| POST | `/api/v1/certificates/{id}/revoke` |
| POST | `/api/v1/discussion-posts/{id}/{action}` |
| POST | `/api/v1/discussions` |
| POST | `/api/v1/discussions/{id}/accept` |
| POST | `/api/v1/discussions/{id}/moderate` |
| POST | `/api/v1/discussions/{id}/posts` |
| POST | `/api/v1/discussions/{id}/report` |
| POST | `/api/v1/offerings/{id}/certificate` |
| POST | `/api/v1/offerings/{id}/sessions` |
| POST | `/api/v1/sessions/{id}/status` |
| PUT | `/api/v1/offerings/{id}/reviews/me` |
| PUT | `/api/v1/sessions/{id}/attendance` |

### assessment

| Method | Path |
|---|---|
| GET | `/api/v1/assessment-schemes` |
| GET | `/api/v1/offerings/{id}/gradebook` |
| GET | `/api/v1/offerings/{id}/internal-marks` |
| GET | `/api/v1/offerings/{id}/internal-marks/export` |
| GET | `/api/v1/offerings/{id}/mark-entries` |
| PATCH | `/api/v1/assessment-schemes/{id}/active` |
| POST | `/api/v1/assessment-schemes` |
| POST | `/api/v1/offerings/{id}/internal-marks/approve` |
| POST | `/api/v1/offerings/{id}/internal-marks/finalize` |
| POST | `/api/v1/offerings/{id}/mark-entries` |
| POST | `/api/v1/offerings/{id}/mark-entries/publish` |

### assignments

| Method | Path |
|---|---|
| DELETE | `/api/v1/assignments/{id}` |
| GET | `/api/v1/assignments/teaching` |
| GET | `/api/v1/assignments/{id}` |
| GET | `/api/v1/assignments/{id}/marks.csv` |
| GET | `/api/v1/assignments/{id}/my-submission` |
| GET | `/api/v1/assignments/{id}/submissions` |
| GET | `/api/v1/assignments/{id}/submissions.zip` |
| GET | `/api/v1/evaluations/moderation-queue` |
| GET | `/api/v1/evaluations/my-queue` |
| GET | `/api/v1/me/results` |
| GET | `/api/v1/offerings/{id}/assignments` |
| GET | `/api/v1/submissions/{id}` |
| PATCH | `/api/v1/assignments/{id}` |
| POST | `/api/v1/assignments/{id}/archive` |
| POST | `/api/v1/assignments/{id}/close` |
| POST | `/api/v1/assignments/{id}/evaluators` |
| POST | `/api/v1/assignments/{id}/my-submission/submit` |
| POST | `/api/v1/assignments/{id}/publish` |
| POST | `/api/v1/assignments/{id}/publish-marks` |
| POST | `/api/v1/offerings/{id}/assignments` |
| POST | `/api/v1/submissions/{id}/evaluation/moderate` |
| POST | `/api/v1/submissions/{id}/evaluation/reopen` |
| POST | `/api/v1/submissions/{id}/evaluation/submit` |
| POST | `/api/v1/submissions/{id}/return` |
| PUT | `/api/v1/assignments/{id}/my-submission/draft` |
| PUT | `/api/v1/submissions/{id}/evaluation` |

### auth

| Method | Path |
|---|---|
| DELETE | `/api/v1/auth/sessions/{id}` |
| GET | `/api/v1/auth/me` |
| GET | `/api/v1/auth/sessions` |
| PATCH | `/api/v1/auth/profile` |
| POST | `/api/v1/auth/change-password` |
| POST | `/api/v1/auth/forgot-password` |
| POST | `/api/v1/auth/login` |
| POST | `/api/v1/auth/logout` |
| POST | `/api/v1/auth/reset-password` |

### content

| Method | Path |
|---|---|
| DELETE | `/api/v1/materials/{id}` |
| DELETE | `/api/v1/materials/{id}/complete` |
| DELETE | `/api/v1/units/{id}` |
| GET | `/api/v1/offerings/{id}/content` |
| PATCH | `/api/v1/materials/{id}` |
| PATCH | `/api/v1/units/{id}` |
| POST | `/api/v1/materials/{id}/complete` |
| POST | `/api/v1/offerings/{id}/materials` |
| POST | `/api/v1/offerings/{id}/materials/reorder` |
| POST | `/api/v1/offerings/{id}/units` |
| POST | `/api/v1/offerings/{id}/units/reorder` |

### courses

| Method | Path |
|---|---|
| DELETE | `/api/v1/offerings/{id}/enroll-request` |
| DELETE | `/api/v1/offerings/{id}/join-code` |
| DELETE | `/api/v1/offerings/{id}/staff/{staffId}` |
| GET | `/api/v1/courses` |
| GET | `/api/v1/offerings` |
| GET | `/api/v1/offerings/catalog` |
| GET | `/api/v1/offerings/{id}` |
| GET | `/api/v1/offerings/{id}/staff` |
| GET | `/api/v1/offerings/{id}/students` |
| PATCH | `/api/v1/courses/{id}` |
| PATCH | `/api/v1/offerings/{id}` |
| PATCH | `/api/v1/offerings/{id}/enrollments/{enrollmentId}` |
| POST | `/api/v1/courses` |
| POST | `/api/v1/enrollments/join` |
| POST | `/api/v1/offerings` |
| POST | `/api/v1/offerings/{id}/archive` |
| POST | `/api/v1/offerings/{id}/clone` |
| POST | `/api/v1/offerings/{id}/enroll-request` |
| POST | `/api/v1/offerings/{id}/join-code` |
| POST | `/api/v1/offerings/{id}/publish` |
| POST | `/api/v1/offerings/{id}/staff` |
| POST | `/api/v1/offerings/{id}/students` |
| POST | `/api/v1/offerings/{id}/unpublish` |
| PUT | `/api/v1/offerings/{id}/image` |

### dashboards & reports

| Method | Path |
|---|---|
| GET | `/api/v1/audit-logs` |
| GET | `/api/v1/dashboard/admin` |
| GET | `/api/v1/dashboard/faculty` |
| GET | `/api/v1/dashboard/student` |
| GET | `/api/v1/me/progress` |
| GET | `/api/v1/reports/course-performance/{offeringId}` |
| GET | `/api/v1/reports/course-performance/{offeringId}/csv` |

### files

| Method | Path |
|---|---|
| GET | `/api/v1/files/{id}/content` |
| GET | `/api/v1/files/{id}/url` |
| POST | `/api/v1/files` |

### health

| Method | Path |
|---|---|
| GET | `/api/v1/health` |

### notifications

| Method | Path |
|---|---|
| GET | `/api/v1/notifications` |
| POST | `/api/v1/notifications/read` |

### quizzes

| Method | Path |
|---|---|
| GET | `/api/v1/me/quizzes` |
| GET | `/api/v1/offerings/{id}/quizzes` |
| GET | `/api/v1/quiz-attempts/{id}` |
| GET | `/api/v1/quizzes/{id}` |
| GET | `/api/v1/quizzes/{id}/results` |
| POST | `/api/v1/offerings/{id}/quizzes` |
| POST | `/api/v1/quiz-attempts/{id}/focus-loss` |
| POST | `/api/v1/quiz-attempts/{id}/submit` |
| POST | `/api/v1/quizzes/{id}/attempts` |
| POST | `/api/v1/quizzes/{id}/close` |
| POST | `/api/v1/quizzes/{id}/publish` |
| POST | `/api/v1/quizzes/{id}/release-results` |
| PUT | `/api/v1/quiz-attempts/{id}/answers` |
| PUT | `/api/v1/quizzes/{id}` |

### users

| Method | Path |
|---|---|
| GET | `/api/v1/users` |
| GET | `/api/v1/users/lookup/staff` |
| GET | `/api/v1/users/{id}` |
| PATCH | `/api/v1/users/{id}` |
| POST | `/api/v1/users` |
| POST | `/api/v1/users/import` |
| POST | `/api/v1/users/{id}/send-reset` |