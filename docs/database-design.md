# Database design

PostgreSQL 16. Schema source: `apps/api/src/db/schema.ts` (Drizzle). Migrations: `apps/api/drizzle/*.sql` (generated with `pnpm db:generate`, applied with `pnpm db:migrate`).

**Conventions**

- UUID primary keys
- `timestamptz` stored in UTC
- `created_at` / `updated_at` on mutable tables
- `numeric(7,2)` for marks
- enums for states
- foreign keys everywhere
- unique constraints for business rules

## Entity-relationship diagram (core)

```mermaid
erDiagram
  institutions ||--o{ departments : has
  departments ||--o{ programs : offers
  programs ||--o{ divisions : has
  divisions ||--o{ batches : has
  institutions ||--o{ academic_years : has
  academic_years ||--o{ semesters : has
  institutions ||--o{ users : employs_or_enrolls
  users }o--o{ roles : user_roles
  roles }o--o{ permissions : role_permissions
  users ||--o{ sessions : signs_in

  departments ||--o{ courses : owns
  courses ||--o{ course_offerings : "runs as"
  semesters ||--o{ course_offerings : schedules
  assessment_schemes ||--o{ course_offerings : "assessed by"
  assessment_schemes ||--o{ assessment_components : has
  course_offerings ||--o{ course_staff : "owner/instructor/evaluator"
  course_offerings ||--o{ enrollments : has
  users ||--o{ enrollments : learns

  course_offerings ||--o{ course_units : contains
  course_units ||--o{ learning_materials : groups
  learning_materials }o--o| file_assets : "file"
  learning_materials ||--o{ material_completions : tracked_by

  course_offerings ||--o{ assignments : sets
  assessment_components ||--o{ assignments : counts_towards
  assignments ||--o{ assignment_questions : has
  assignments ||--o{ rubric_criteria : marked_by
  assignments ||--o{ submissions : receives
  users ||--o{ submissions : submits
  submissions ||--o{ submission_attempts : versions
  submission_attempts ||--o{ submission_files : attaches
  submission_files }o--|| file_assets : file
  submission_attempts ||--o| evaluations : "evaluated in"
  evaluations ||--o{ evaluation_criteria : scores
  evaluations ||--o{ grade_history : "append-only"

  course_offerings ||--o{ mark_entries : manual_marks
  course_offerings ||--o{ internal_marks_snapshots : finalised
  course_offerings ||--o{ quizzes : sets
  quizzes ||--o{ quiz_questions : has
  quizzes ||--o{ quiz_attempts : receives
  quiz_attempts ||--o{ quiz_answers : records
```

The diagram omits the communication tables: `announcements`, `notifications`, `calendar_events`, `live_sessions` → `session_attendance`, `discussion_threads` → `discussion_posts`, `course_reviews`, `certificates`. It also omits the platform tables: `audit_logs`, `email_outbox`, `password_reset_tokens`, `system_settings`.

## Table groups (52 tables)

| Group | Tables |
|---|---|
| Organisation | institutions, departments, programs, academic_years, semesters, divisions, batches, system_settings |
| Identity | users, roles, permissions, role_permissions, user_roles, sessions, password_reset_tokens |
| Courses | courses, course_offerings, course_staff, enrollments |
| Content | course_units, learning_materials, material_completions, file_assets |
| Assessment | assignments, assignment_questions, rubric_criteria, submissions, submission_attempts, submission_files, evaluations, evaluation_criteria, grade_history |
| Internal marks | assessment_schemes, assessment_components, mark_entries, internal_marks_snapshots |
| Quizzes | quizzes, quiz_questions, quiz_attempts, quiz_answers |
| Communication | announcements, notifications, calendar_events, live_sessions, session_attendance, discussion_threads, discussion_posts, course_reviews, certificates, email_outbox |
| Platform | audit_logs |

## Important constraints

| Rule | Enforcement |
|---|---|
| No duplicate enrollment | `UNIQUE(offering_id, user_id)` on `enrollments` |
| One submission record per student per assignment | `UNIQUE(assignment_id, student_id)` + row lock on submit |
| Attempts are numbered and kept | `UNIQUE(submission_id, attempt_no)`; final attempts are never updated |
| One evaluation per attempt | `UNIQUE(attempt_id)` on `evaluations` |
| One review / certificate per student per course | Unique indexes |
| Registration number and employee ID unique per institution | Unique indexes (NULLs allowed) |
| Scheme versions | `UNIQUE(institution_id, name, version)`; new versions never overwrite old ones |
| Join codes globally unique | `UNIQUE(join_code)` |

## Transaction boundaries

The following operations each run in a single transaction:

- user creation and roles
- offering creation and owner staff row
- clone
- submission save and submit (with `FOR UPDATE`)
- evaluation save and transitions (plus grade history and audit)
- publish marks
- finalise internal marks
- manual mark entry
- attendance recording
- password reset (token use, new hash and session revocation)

## Soft delete

Used only where history matters:

- `learning_materials.deleted_at` keeps completion records valid.
- Offerings are **archived**, not deleted.
- Users are **deactivated**, not deleted.
