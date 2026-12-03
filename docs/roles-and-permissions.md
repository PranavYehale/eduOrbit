# Roles & permissions

Authorization has two layers. **Both are enforced by the API.** The UI only hides what the API would refuse anyway.

## 1. Institution roles → permissions

The source of truth is `packages/shared/src/roles.ts`, seeded into the `roles`, `permissions` and `role_permissions` tables.

| Permission | Super admin | College admin | HOD | Faculty | Evaluator | Student |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| platform.manage | ✓ | | | | | |
| institution.manage, settings.manage | ✓ | ✓ | | | | |
| users.read | ✓ | ✓ | ✓ (own dept) | | | |
| users.manage | ✓ | ✓ | | | | |
| academic.manage | ✓ | ✓ | | | | |
| courses.create | ✓ | ✓ | ✓ | ✓ | | |
| courses.read_all | ✓ | ✓ | ✓ (own dept) | | | |
| courses.manage_all, enrollments.manage_all | ✓ | ✓ | | | | |
| assessment_schemes.manage | ✓ | ✓ | | | | |
| marks.approve | ✓ | ✓ | ✓ | | | |
| marks.lock | ✓ | ✓ | | | | |
| reports.institution | ✓ | ✓ | | | | |
| reports.department | ✓ | ✓ | ✓ | | | |
| announcements.institution | ✓ | ✓ | ✓ | | | |
| audit.read | ✓ | ✓ | | | | |
| faculty.teach | ✓ | ✓ | ✓ | ✓ | | |
| evaluate.assigned | ✓ | ✓ | | | ✓ | |
| student.learn | ✓ | ✓ | | | | ✓ |

Further rules:

- Only a super admin can grant the super-admin role or edit a super-admin account.
- Administrators cannot deactivate themselves or remove their own admin role.

## 2. Course-scoped roles (per offering)

These are held in `course_staff` and are independent of institution roles. A faculty member can be owner of one course and evaluator of another.

| Capability | Owner | Instructor | Evaluator | Learner (active enrollment) | Overseer (HOD of dept / institution reports) | College admin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| View course | ✓ | ✓ | ✓ | ✓ (published only) | ✓ (read-only) | ✓ |
| Content, assignments, quizzes, sessions, announcements | ✓ | ✓ | | | | ✓ |
| Settings, staff, join codes, publish/archive, enroll students | ✓ | | | | | ✓ |
| Evaluate any submission | ✓ | ✓ | | | | ✓ |
| Evaluate **assigned** submissions | ✓ | ✓ | ✓ | | | ✓ |
| Publish marks | ✓ | ✓ | | | | ✓ |
| Moderate (approve/send back) | ✓ (not own evaluations) | | | | ✓ with marks.approve | ✓ |
| Reopen published marks | ✓ | | | | | ✓ |
| Finalise internal marks | ✓ | | | | | ✓ |
| Approve internal marks | | | | | ✓ with marks.approve | ✓ |
| Submit work, take quizzes, review, certificate | | | | ✓ | | |

Implementation: `AccessService.offering()` returns these flags. Each service calls `assertView`, `assertManage` or `assertAdminister`.

**Not-found vs forbidden:** callers with no relationship to a course get **404**, so the course's existence isn't revealed. Callers who can see the course but lack a specific right get **403**.

## Guarantees covered by tests

All of the following are tested in `apps/api/test/*.e2e-spec.ts`:

- A student cannot read another student's submission or file (404).
- Students cannot save, submit or publish evaluations (403/404).
- An evaluator cannot open an unassigned course (404) and sees only submissions assigned to them.
- Evaluators cannot publish marks. Moderators cannot approve their own evaluation.
- Students can't see join codes, gradebooks, rosters, user lists or audit logs.
- Deactivation and role changes revoke existing sessions.
