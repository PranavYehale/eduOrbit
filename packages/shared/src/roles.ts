export const ROLE_KEYS = [
  'SUPER_ADMIN',
  'COLLEGE_ADMIN',
  'HOD',
  'FACULTY',
  'EVALUATOR',
  'STUDENT',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const ROLE_LABELS: Record<RoleKey, string> = {
  SUPER_ADMIN: 'Super Administrator',
  COLLEGE_ADMIN: 'College Administrator',
  HOD: 'HOD / Department Coordinator',
  FACULTY: 'Faculty',
  EVALUATOR: 'Evaluator / Examiner',
  STUDENT: 'Student',
};

/** Course-scoped staff roles (held per course offering, independent of global roles). */
export const COURSE_STAFF_ROLES = ['OWNER', 'INSTRUCTOR', 'EVALUATOR'] as const;
export type CourseStaffRole = (typeof COURSE_STAFF_ROLES)[number];

export const PERMISSIONS = {
  PLATFORM_MANAGE: 'platform.manage',
  INSTITUTION_MANAGE: 'institution.manage',
  USERS_READ: 'users.read',
  USERS_MANAGE: 'users.manage',
  ACADEMIC_MANAGE: 'academic.manage',
  COURSES_CREATE: 'courses.create',
  COURSES_READ_ALL: 'courses.read_all',
  COURSES_MANAGE_ALL: 'courses.manage_all',
  ENROLLMENTS_MANAGE_ALL: 'enrollments.manage_all',
  ASSESSMENT_SCHEMES_MANAGE: 'assessment_schemes.manage',
  MARKS_APPROVE: 'marks.approve',
  MARKS_LOCK: 'marks.lock',
  REPORTS_DEPARTMENT: 'reports.department',
  REPORTS_INSTITUTION: 'reports.institution',
  ANNOUNCEMENTS_INSTITUTION: 'announcements.institution',
  AUDIT_READ: 'audit.read',
  SETTINGS_MANAGE: 'settings.manage',
  TEACH: 'faculty.teach',
  EVALUATE_ASSIGNED: 'evaluate.assigned',
  LEARN: 'student.learn',
} as const;
export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const P = PERMISSIONS;
const ALL = Object.values(P) as Permission[];

/** Default role → permission mapping. Seeded into the database; admins may edit later. */
export const DEFAULT_ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  SUPER_ADMIN: ALL,
  COLLEGE_ADMIN: ALL.filter((p) => p !== P.PLATFORM_MANAGE),
  HOD: [
    P.USERS_READ,
    P.COURSES_CREATE,
    P.COURSES_READ_ALL,
    P.MARKS_APPROVE,
    P.REPORTS_DEPARTMENT,
    P.ANNOUNCEMENTS_INSTITUTION,
    P.TEACH,
  ],
  FACULTY: [P.COURSES_CREATE, P.TEACH],
  EVALUATOR: [P.EVALUATE_ASSIGNED],
  STUDENT: [P.LEARN],
};

/** Which portal a role lands on after login (highest-privilege first). */
export function landingPathFor(roles: readonly string[]): string {
  if (roles.includes('SUPER_ADMIN') || roles.includes('COLLEGE_ADMIN') || roles.includes('HOD'))
    return '/admin/dashboard';
  if (roles.includes('FACULTY')) return '/faculty/dashboard';
  if (roles.includes('EVALUATOR')) return '/evaluator/dashboard';
  return '/student/dashboard';
}
