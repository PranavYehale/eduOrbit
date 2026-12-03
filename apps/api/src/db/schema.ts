/**
 * EduOrbit relational schema (PostgreSQL, Drizzle ORM).
 * Conventions: UUID primary keys, timestamptz in UTC, academic history preserved
 * (archive instead of delete; versioned submission attempts; append-only grade history & audit log).
 * Migrations are generated from this file with `pnpm db:generate` into ./drizzle.
 */
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () =>
  ts('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const marks = (name: string) => numeric(name, { precision: 7, scale: 2, mode: 'number' });
const pct = (name: string) => numeric(name, { precision: 5, scale: 2, mode: 'number' });

// ───────────────────────────── Enums ─────────────────────────────
export const userStatus = pgEnum('user_status', ['ACTIVE', 'INACTIVE', 'PENDING']);
export const courseType = pgEnum('course_type', ['THEORY', 'PRACTICAL', 'LAB', 'PROJECT', 'ACTIVITY']);
export const offeringStatus = pgEnum('offering_status', ['DRAFT', 'PUBLISHED', 'ARCHIVED']);
export const enrollmentMode = pgEnum('enrollment_mode', ['OPEN', 'APPROVAL', 'CODE_ONLY', 'ADMIN_ONLY']);
export const enrollmentStatus = pgEnum('enrollment_status', ['PENDING', 'APPROVED', 'ACTIVE', 'REJECTED', 'WITHDRAWN', 'COMPLETED']);
export const enrollmentSource = pgEnum('enrollment_source', ['CODE', 'REQUEST', 'ADMIN', 'IMPORT', 'OPEN']);
export const staffRole = pgEnum('staff_role', ['OWNER', 'INSTRUCTOR', 'EVALUATOR']);
export const materialKind = pgEnum('material_kind', ['FILE', 'LINK', 'VIDEO', 'NOTE']);
export const filePurpose = pgEnum('file_purpose', ['MATERIAL', 'SUBMISSION', 'AVATAR', 'ANNOUNCEMENT', 'CERTIFICATE', 'DISCUSSION', 'IMPORT']);
export const scanStatus = pgEnum('scan_status', ['PENDING', 'CLEAN', 'INFECTED', 'SKIPPED']);
export const assignmentKind = pgEnum('assignment_kind', ['SUBJECTIVE', 'FILE_UPLOAD', 'TEXT', 'QUESTION_SET', 'PROGRAMMING', 'LAB', 'PROJECT', 'CIE']);
export const assignmentStatus = pgEnum('assignment_status', ['DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED']);
export const latePolicy = pgEnum('late_policy', ['DISALLOW', 'ALLOW', 'ALLOW_WITH_PENALTY']);
export const questionType = pgEnum('question_type', ['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE', 'FILL_BLANK', 'SINGLE_WORD', 'NUMERIC', 'MATCH', 'SHORT_ANSWER', 'LONG_ANSWER']);
export const submissionStatus = pgEnum('submission_status', ['DRAFT', 'SUBMITTED', 'SUBMITTED_LATE', 'UNDER_EVALUATION', 'RETURNED', 'RESUBMITTED', 'EVALUATED', 'PUBLISHED']);
export const evaluationStatus = pgEnum('evaluation_status', ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PUBLISHED']);
export const componentCategory = pgEnum('component_category', ['ASSIGNMENT', 'UNIT_TEST', 'QUIZ', 'PRACTICAL', 'CASE_STUDY', 'PRESENTATION', 'PROJECT', 'OTHER']);
export const aggregation = pgEnum('aggregation', ['AVERAGE', 'BEST_N', 'SUM']);
export const markStatus = pgEnum('mark_status', ['DRAFT', 'PUBLISHED']);
export const announcementAudience = pgEnum('announcement_audience', ['ALL', 'STUDENTS', 'FACULTY', 'COURSE']);
export const publishState = pgEnum('publish_state', ['DRAFT', 'PUBLISHED']);
export const eventType = pgEnum('event_type', ['LECTURE', 'WEBINAR', 'EXAM', 'DEADLINE', 'HOLIDAY', 'EVENT', 'PERSONAL']);
export const sessionType = pgEnum('session_type', ['LECTURE', 'WEBINAR', 'LAB', 'TUTORIAL']);
export const sessionStatus = pgEnum('session_status', ['SCHEDULED', 'CANCELLED', 'COMPLETED']);
export const reviewStatus = pgEnum('review_status', ['VISIBLE', 'HIDDEN']);
export const quizStatus = pgEnum('quiz_status', ['DRAFT', 'PUBLISHED', 'CLOSED']);
export const quizAttemptStatus = pgEnum('quiz_attempt_status', ['IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED']);
export const outboxStatus = pgEnum('outbox_status', ['PENDING', 'SENT', 'FAILED']);

// ─────────────────────── Institution & academic structure ───────────────────────
export const institutions = pgTable('institutions', {
  id: id(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const departments = pgTable(
  'departments',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    name: text('name').notNull(),
    code: text('code').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('departments_inst_code_uq').on(t.institutionId, t.code)],
);

export const programs = pgTable(
  'programs',
  {
    id: id(),
    departmentId: uuid('department_id').notNull().references(() => departments.id),
    name: text('name').notNull(),
    code: text('code').notNull(),
    durationYears: integer('duration_years').notNull().default(4),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('programs_dept_code_uq').on(t.departmentId, t.code)],
);

export const academicYears = pgTable(
  'academic_years',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    label: text('label').notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    isCurrent: boolean('is_current').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('academic_years_inst_label_uq').on(t.institutionId, t.label)],
);

export const semesters = pgTable(
  'semesters',
  {
    id: id(),
    academicYearId: uuid('academic_year_id').notNull().references(() => academicYears.id),
    number: integer('number').notNull(),
    name: text('name').notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    isCurrent: boolean('is_current').notNull().default(false),
    /** When set, internal marks for offerings in this semester are locked. */
    marksLockedAt: ts('marks_locked_at'),
    marksLockedById: uuid('marks_locked_by_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('semesters_year_number_uq').on(t.academicYearId, t.number)],
);

export const divisions = pgTable(
  'divisions',
  {
    id: id(),
    programId: uuid('program_id').notNull().references(() => programs.id),
    name: text('name').notNull(),
    yearOfStudy: integer('year_of_study').notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('divisions_prog_year_name_uq').on(t.programId, t.yearOfStudy, t.name)],
);

export const batches = pgTable(
  'batches',
  {
    id: id(),
    divisionId: uuid('division_id').notNull().references(() => divisions.id),
    name: text('name').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('batches_div_name_uq').on(t.divisionId, t.name)],
);

// ─────────────────────────────── Identity ───────────────────────────────
export const files = pgTable(
  'file_assets',
  {
    id: id(),
    storageKey: text('storage_key').notNull().unique(),
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    purpose: filePurpose('purpose').notNull(),
    ownerId: uuid('owner_id').notNull(),
    scanStatus: scanStatus('scan_status').notNull().default('PENDING'),
    /** Set once referenced by a material/submission/etc. Unattached files are cleaned up after 24h. */
    attachedAt: ts('attached_at'),
    createdAt: createdAt(),
  },
  (t) => [index('file_assets_owner_idx').on(t.ownerId, t.createdAt), index('file_assets_attached_idx').on(t.attachedAt, t.createdAt)],
);

export const users = pgTable(
  'users',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    phone: text('phone'),
    status: userStatus('status').notNull().default('ACTIVE'),
    registrationNo: text('registration_no'),
    rollNo: text('roll_no'),
    employeeId: text('employee_id'),
    departmentId: uuid('department_id').references(() => departments.id),
    programId: uuid('program_id').references(() => programs.id),
    divisionId: uuid('division_id').references(() => divisions.id),
    batchId: uuid('batch_id').references(() => batches.id),
    currentSemesterNo: integer('current_semester_no'),
    avatarFileId: uuid('avatar_file_id').references(() => files.id),
    emailVerifiedAt: ts('email_verified_at'),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: ts('locked_until'),
    lastLoginAt: ts('last_login_at'),
    passwordChangedAt: ts('password_changed_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_inst_regno_uq').on(t.institutionId, t.registrationNo),
    uniqueIndex('users_inst_empid_uq').on(t.institutionId, t.employeeId),
    index('users_name_idx').on(t.institutionId, t.lastName, t.firstName),
  ],
);

export const roles = pgTable('roles', {
  id: id(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  createdAt: createdAt(),
});

export const permissions = pgTable('permissions', {
  id: id(),
  key: text('key').notNull().unique(),
  description: text('description'),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id').notNull().references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the opaque token; the raw token only lives in the httpOnly cookie. */
    tokenHash: text('token_hash').notNull().unique(),
    csrfToken: text('csrf_token').notNull(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdAt: createdAt(),
});

export const emailOutbox = pgTable(
  'email_outbox',
  {
    id: id(),
    to: text('to').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    status: outboxStatus('status').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    createdAt: createdAt(),
    sentAt: ts('sent_at'),
  },
  (t) => [index('email_outbox_status_idx').on(t.status, t.createdAt)],
);

// ─────────────────────────────── Courses ───────────────────────────────
/** Reusable course definition (syllabus level). Semester instances are course offerings. */
export const courses = pgTable(
  'courses',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    departmentId: uuid('department_id').notNull().references(() => departments.id),
    code: text('code').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    credits: numeric('credits', { precision: 4, scale: 1, mode: 'number' }).notNull().default(3),
    courseType: courseType('course_type').notNull().default('THEORY'),
    patternVersion: text('pattern_version'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('courses_inst_code_uq').on(t.institutionId, t.code)],
);

/** Versioned internal-assessment scheme. Never edited once used — a new version is created. */
export const assessmentSchemes = pgTable(
  'assessment_schemes',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    name: text('name').notNull(),
    version: integer('version').notNull().default(1),
    description: text('description'),
    patternLabel: text('pattern_label'),
    courseType: courseType('course_type'),
    programId: uuid('program_id').references(() => programs.id),
    totalMarks: marks('total_marks').notNull(),
    passingPercent: pct('passing_percent'),
    roundTo: integer('round_to').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdById: uuid('created_by_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('assessment_schemes_name_ver_uq').on(t.institutionId, t.name, t.version)],
);

export const assessmentComponents = pgTable(
  'assessment_components',
  {
    id: id(),
    schemeId: uuid('scheme_id').notNull().references(() => assessmentSchemes.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    name: text('name').notNull(),
    category: componentCategory('category').notNull(),
    weight: marks('weight').notNull(),
    aggregation: aggregation('aggregation').notNull().default('AVERAGE'),
    bestN: integer('best_n'),
    position: integer('position').notNull(),
  },
  (t) => [uniqueIndex('assessment_components_scheme_key_uq').on(t.schemeId, t.key)],
);

export const offerings = pgTable(
  'course_offerings',
  {
    id: id(),
    courseId: uuid('course_id').notNull().references(() => courses.id),
    semesterId: uuid('semester_id').notNull().references(() => semesters.id),
    programId: uuid('program_id').references(() => programs.id),
    divisionId: uuid('division_id').references(() => divisions.id),
    batchId: uuid('batch_id').references(() => batches.id),
    title: text('title').notNull(),
    description: text('description'),
    status: offeringStatus('status').notNull().default('DRAFT'),
    enrollmentMode: enrollmentMode('enrollment_mode').notNull().default('CODE_ONLY'),
    listedInCatalog: boolean('listed_in_catalog').notNull().default(false),
    capacity: integer('capacity'),
    startDate: date('start_date', { mode: 'string' }),
    endDate: date('end_date', { mode: 'string' }),
    learningOutcomes: text('learning_outcomes').array().notNull().default(sql`'{}'::text[]`),
    prerequisites: text('prerequisites'),
    usefulLinks: jsonb('useful_links').$type<{ title: string; url: string }[]>().notNull().default([]),
    imageFileId: uuid('image_file_id').references(() => files.id),
    joinCode: text('join_code').unique(),
    joinCodeExpiresAt: ts('join_code_expires_at'),
    certificateEnabled: boolean('certificate_enabled').notNull().default(true),
    certificateMinCompletion: integer('certificate_min_completion').notNull().default(80),
    certificateMinPercent: pct('certificate_min_percent'),
    assessmentSchemeId: uuid('assessment_scheme_id').references(() => assessmentSchemes.id),
    createdById: uuid('created_by_id').notNull(),
    publishedAt: ts('published_at'),
    archivedAt: ts('archived_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('offerings_sem_status_idx').on(t.semesterId, t.status), index('offerings_course_idx').on(t.courseId)],
);

export const courseStaff = pgTable(
  'course_staff',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id),
    role: staffRole('role').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('course_staff_uq').on(t.offeringId, t.userId, t.role), index('course_staff_user_idx').on(t.userId)],
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id),
    status: enrollmentStatus('status').notNull().default('PENDING'),
    source: enrollmentSource('source').notNull(),
    decidedById: uuid('decided_by_id'),
    decidedAt: ts('decided_at'),
    lastAccessAt: ts('last_access_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('enrollments_uq').on(t.offeringId, t.userId), index('enrollments_user_idx').on(t.userId, t.status)],
);

// ─────────────────────────────── Content ───────────────────────────────
export const units = pgTable(
  'course_units',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    position: integer('position').notNull(),
    releaseAt: ts('release_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('units_offering_idx').on(t.offeringId, t.position)],
);

export const materials = pgTable(
  'learning_materials',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    unitId: uuid('unit_id').references(() => units.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description'),
    kind: materialKind('kind').notNull(),
    fileId: uuid('file_id').references(() => files.id),
    url: text('url'),
    body: text('body'),
    position: integer('position').notNull().default(0),
    isDownloadable: boolean('is_downloadable').notNull().default(true),
    isRequired: boolean('is_required').notNull().default(true),
    releaseAt: ts('release_at'),
    createdById: uuid('created_by_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Soft delete keeps completion history intact. */
    deletedAt: ts('deleted_at'),
  },
  (t) => [index('materials_offering_idx').on(t.offeringId, t.unitId, t.position)],
);

export const materialCompletions = pgTable(
  'material_completions',
  {
    id: id(),
    materialId: uuid('material_id').notNull().references(() => materials.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id),
    completedAt: ts('completed_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('material_completions_uq').on(t.materialId, t.userId)],
);

// ─────────────────────────── Assignments & submissions ───────────────────────────
export const assignments = pgTable(
  'assignments',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    unitId: uuid('unit_id').references(() => units.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    instructions: text('instructions'),
    kind: assignmentKind('kind').notNull().default('SUBJECTIVE'),
    status: assignmentStatus('status').notNull().default('DRAFT'),
    maxMarks: marks('max_marks').notNull(),
    startAt: ts('start_at'),
    dueAt: ts('due_at').notNull(),
    gracePeriodMinutes: integer('grace_period_minutes').notNull().default(0),
    latePolicy: latePolicy('late_policy').notNull().default('ALLOW'),
    latePenaltyPercent: pct('late_penalty_percent').notNull().default(0),
    closeAt: ts('close_at'),
    maxAttempts: integer('max_attempts').notNull().default(1),
    allowFileUpload: boolean('allow_file_upload').notNull().default(true),
    allowTextAnswer: boolean('allow_text_answer').notNull().default(true),
    allowedExtensions: text('allowed_extensions').array().notNull().default(sql`'{}'::text[]`),
    maxFileSizeMb: integer('max_file_size_mb').notNull().default(10),
    maxFiles: integer('max_files').notNull().default(3),
    isRequired: boolean('is_required').notNull().default(true),
    isGroup: boolean('is_group').notNull().default(false),
    requiresModeration: boolean('requires_moderation').notNull().default(false),
    defaultEvaluatorId: uuid('default_evaluator_id').references(() => users.id),
    assessmentComponentId: uuid('assessment_component_id').references(() => assessmentComponents.id),
    programmingConfig: jsonb('programming_config').$type<{
      language: string;
      starterCode?: string;
      testCases?: { input?: string; expected?: string; description?: string }[];
    } | null>(),
    publishedAt: ts('published_at'),
    createdById: uuid('created_by_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('assignments_offering_idx').on(t.offeringId, t.status, t.dueAt)],
);

export const assignmentQuestions = pgTable(
  'assignment_questions',
  {
    id: id(),
    assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    type: questionType('type').notNull(),
    prompt: text('prompt').notNull(),
    options: jsonb('options').$type<{ id: string; text: string }[] | null>(),
    pairs: jsonb('pairs').$type<{ left: string; right: string }[] | null>(),
    /** Answer key. NEVER serialised to students. */
    correct: jsonb('correct').$type<unknown>(),
    marks: marks('marks').notNull(),
    negativeMarks: marks('negative_marks').notNull().default(0),
  },
  (t) => [index('assignment_questions_idx').on(t.assignmentId, t.position)],
);

export const rubricCriteria = pgTable('rubric_criteria', {
  id: id(),
  assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  maxMarks: marks('max_marks').notNull(),
  position: integer('position').notNull(),
});

export const submissions = pgTable(
  'submissions',
  {
    id: id(),
    assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id').notNull().references(() => users.id),
    status: submissionStatus('status').notNull().default('DRAFT'),
    attemptCount: integer('attempt_count').notNull().default(0),
    evaluatorId: uuid('evaluator_id').references(() => users.id),
    returnNote: text('return_note'),
    firstSubmittedAt: ts('first_submitted_at'),
    lastSubmittedAt: ts('last_submitted_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('submissions_uq').on(t.assignmentId, t.studentId), index('submissions_evaluator_idx').on(t.evaluatorId, t.status)],
);

/** Immutable once isFinal = true. A draft attempt is mutable until submitted. */
export const submissionAttempts = pgTable(
  'submission_attempts',
  {
    id: id(),
    submissionId: uuid('submission_id').notNull().references(() => submissions.id, { onDelete: 'cascade' }),
    attemptNo: integer('attempt_no').notNull(),
    textAnswer: text('text_answer'),
    answers: jsonb('answers').$type<Record<string, unknown> | null>(),
    isFinal: boolean('is_final').notNull().default(false),
    isLate: boolean('is_late').notNull().default(false),
    lateMinutes: integer('late_minutes').notNull().default(0),
    submittedAt: ts('submitted_at'),
    receiptCode: text('receipt_code').unique(),
    contentHash: text('content_hash'),
    autoScore: marks('auto_score'),
    needsManual: boolean('needs_manual').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('submission_attempts_uq').on(t.submissionId, t.attemptNo)],
);

export const submissionFiles = pgTable(
  'submission_files',
  {
    id: id(),
    attemptId: uuid('attempt_id').notNull().references(() => submissionAttempts.id, { onDelete: 'cascade' }),
    fileId: uuid('file_id').notNull().references(() => files.id),
  },
  (t) => [uniqueIndex('submission_files_uq').on(t.attemptId, t.fileId)],
);

export const evaluations = pgTable(
  'evaluations',
  {
    id: id(),
    submissionId: uuid('submission_id').notNull().references(() => submissions.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull().references(() => submissionAttempts.id, { onDelete: 'cascade' }),
    evaluatorId: uuid('evaluator_id').notNull().references(() => users.id),
    status: evaluationStatus('status').notNull().default('DRAFT'),
    awardedMarks: marks('awarded_marks').notNull().default(0),
    latePenalty: marks('late_penalty').notNull().default(0),
    finalMarks: marks('final_marks').notNull().default(0),
    questionMarks: jsonb('question_marks').$type<Record<string, number> | null>(),
    feedback: text('feedback'),
    moderationNote: text('moderation_note'),
    submittedAt: ts('submitted_at'),
    approvedById: uuid('approved_by_id'),
    approvedAt: ts('approved_at'),
    publishedById: uuid('published_by_id'),
    publishedAt: ts('published_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('evaluations_attempt_uq').on(t.attemptId), index('evaluations_submission_idx').on(t.submissionId), index('evaluations_status_idx').on(t.status)],
);

export const evaluationCriteria = pgTable(
  'evaluation_criteria',
  {
    id: id(),
    evaluationId: uuid('evaluation_id').notNull().references(() => evaluations.id, { onDelete: 'cascade' }),
    criterionId: uuid('criterion_id').notNull().references(() => rubricCriteria.id, { onDelete: 'cascade' }),
    awarded: marks('awarded').notNull(),
    comment: text('comment'),
  },
  (t) => [uniqueIndex('evaluation_criteria_uq').on(t.evaluationId, t.criterionId)],
);

/** Append-only record of every mark / status change on an evaluation. */
export const gradeHistory = pgTable(
  'grade_history',
  {
    id: id(),
    evaluationId: uuid('evaluation_id').notNull().references(() => evaluations.id, { onDelete: 'cascade' }),
    changedById: uuid('changed_by_id').notNull(),
    action: text('action').notNull(),
    fromMarks: marks('from_marks'),
    toMarks: marks('to_marks'),
    fromStatus: evaluationStatus('from_status'),
    toStatus: evaluationStatus('to_status'),
    reason: text('reason'),
    createdAt: createdAt(),
  },
  (t) => [index('grade_history_eval_idx').on(t.evaluationId, t.createdAt)],
);

// ───────────────────────────── Assessment engine ─────────────────────────────
/** Marks recorded directly (e.g. offline unit test, viva) against a component. */
export const markEntries = pgTable(
  'mark_entries',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    componentId: uuid('component_id').notNull().references(() => assessmentComponents.id),
    studentId: uuid('student_id').notNull().references(() => users.id),
    itemTitle: text('item_title').notNull(),
    obtained: marks('obtained'),
    maximum: marks('maximum').notNull(),
    status: markStatus('status').notNull().default('DRAFT'),
    enteredById: uuid('entered_by_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('mark_entries_uq').on(t.offeringId, t.componentId, t.studentId, t.itemTitle)],
);

/** Frozen result produced when internal marks are finalised for an offering. */
export const internalMarksSnapshots = pgTable(
  'internal_marks_snapshots',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id').notNull().references(() => users.id),
    schemeId: uuid('scheme_id').notNull().references(() => assessmentSchemes.id),
    calcVersion: text('calc_version').notNull(),
    breakdown: jsonb('breakdown').notNull(),
    total: marks('total').notNull(),
    totalMarks: marks('total_marks').notNull(),
    approvedById: uuid('approved_by_id'),
    approvedAt: ts('approved_at'),
    finalizedById: uuid('finalized_by_id').notNull(),
    finalizedAt: ts('finalized_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('internal_marks_snapshots_uq').on(t.offeringId, t.studentId)],
);

// ─────────────────────────────── Quizzes ───────────────────────────────
export const quizzes = pgTable(
  'quizzes',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    instructions: text('instructions'),
    status: quizStatus('status').notNull().default('DRAFT'),
    durationMinutes: integer('duration_minutes').notNull(),
    startAt: ts('start_at').notNull(),
    endAt: ts('end_at').notNull(),
    maxAttempts: integer('max_attempts').notNull().default(1),
    shuffleQuestions: boolean('shuffle_questions').notNull().default(true),
    shuffleOptions: boolean('shuffle_options').notNull().default(true),
    showResultsImmediately: boolean('show_results_immediately').notNull().default(false),
    resultsReleasedAt: ts('results_released_at'),
    assessmentComponentId: uuid('assessment_component_id').references(() => assessmentComponents.id),
    createdById: uuid('created_by_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('quizzes_offering_idx').on(t.offeringId, t.status)],
);

export const quizQuestions = pgTable('quiz_questions', {
  id: id(),
  quizId: uuid('quiz_id').notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  type: questionType('type').notNull(),
  prompt: text('prompt').notNull(),
  options: jsonb('options').$type<{ id: string; text: string }[] | null>(),
  pairs: jsonb('pairs').$type<{ left: string; right: string }[] | null>(),
  correct: jsonb('correct').$type<unknown>(),
  marks: marks('marks').notNull(),
  negativeMarks: marks('negative_marks').notNull().default(0),
});

export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: id(),
    quizId: uuid('quiz_id').notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id').notNull().references(() => users.id),
    attemptNo: integer('attempt_no').notNull(),
    status: quizAttemptStatus('status').notNull().default('IN_PROGRESS'),
    order: jsonb('order').$type<{ questionIds: string[]; optionOrder: Record<string, string[]>; rightOrder: Record<string, string[]> }>().notNull(),
    startedAt: ts('started_at').notNull().defaultNow(),
    deadlineAt: ts('deadline_at').notNull(),
    submittedAt: ts('submitted_at'),
    score: marks('score'),
    maxScore: marks('max_score').notNull(),
    focusLossCount: integer('focus_loss_count').notNull().default(0),
  },
  (t) => [uniqueIndex('quiz_attempts_uq').on(t.quizId, t.studentId, t.attemptNo)],
);

export const quizAnswers = pgTable(
  'quiz_answers',
  {
    id: id(),
    attemptId: uuid('attempt_id').notNull().references(() => quizAttempts.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id').notNull().references(() => quizQuestions.id, { onDelete: 'cascade' }),
    answer: jsonb('answer').$type<unknown>(),
    flagged: boolean('flagged').notNull().default(false),
    isCorrect: boolean('is_correct'),
    awarded: marks('awarded'),
    savedAt: ts('saved_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('quiz_answers_uq').on(t.attemptId, t.questionId)],
);

// ─────────────────────────── Communication & activities ───────────────────────────
export const announcements = pgTable(
  'announcements',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    offeringId: uuid('offering_id').references(() => offerings.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').notNull().references(() => users.id),
    title: text('title').notNull(),
    body: text('body').notNull(),
    audience: announcementAudience('audience').notNull().default('ALL'),
    isPinned: boolean('is_pinned').notNull().default(false),
    status: publishState('status').notNull().default('PUBLISHED'),
    publishedAt: ts('published_at'),
    expiresAt: ts('expires_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('announcements_inst_idx').on(t.institutionId, t.status, t.publishedAt), index('announcements_offering_idx').on(t.offeringId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    link: text('link'),
    readAt: ts('read_at'),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.readAt, t.createdAt)],
);

export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    offeringId: uuid('offering_id').references(() => offerings.id, { onDelete: 'cascade' }),
    /** Set for personal reminders (visible only to the owner). */
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    type: eventType('type').notNull(),
    startAt: ts('start_at').notNull(),
    endAt: ts('end_at').notNull(),
    allDay: boolean('all_day').notNull().default(false),
    createdById: uuid('created_by_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('calendar_events_inst_idx').on(t.institutionId, t.startAt), index('calendar_events_owner_idx').on(t.ownerId, t.startAt)],
);

export const liveSessions = pgTable(
  'live_sessions',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    type: sessionType('type').notNull().default('LECTURE'),
    status: sessionStatus('status').notNull().default('SCHEDULED'),
    startAt: ts('start_at').notNull(),
    endAt: ts('end_at').notNull(),
    hostId: uuid('host_id').notNull().references(() => users.id),
    meetingUrl: text('meeting_url'),
    recordingUrl: text('recording_url'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('live_sessions_offering_idx').on(t.offeringId, t.startAt)],
);

export const sessionAttendance = pgTable(
  'session_attendance',
  {
    id: id(),
    sessionId: uuid('session_id').notNull().references(() => liveSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id),
    attended: boolean('attended').notNull().default(true),
    markedAt: ts('marked_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('session_attendance_uq').on(t.sessionId, t.userId)],
);

export const discussionThreads = pgTable(
  'discussion_threads',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').notNull().references(() => users.id),
    title: text('title').notNull(),
    body: text('body').notNull(),
    isPinned: boolean('is_pinned').notNull().default(false),
    isLocked: boolean('is_locked').notNull().default(false),
    acceptedPostId: uuid('accepted_post_id'),
    reportCount: integer('report_count').notNull().default(0),
    hiddenAt: ts('hidden_at'),
    lastActivityAt: ts('last_activity_at').notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('discussion_threads_idx').on(t.offeringId, t.isPinned, t.lastActivityAt)],
);

export const discussionPosts = pgTable(
  'discussion_posts',
  {
    id: id(),
    threadId: uuid('thread_id').notNull().references(() => discussionThreads.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').notNull().references(() => users.id),
    body: text('body').notNull(),
    reportCount: integer('report_count').notNull().default(0),
    hiddenAt: ts('hidden_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('discussion_posts_idx').on(t.threadId, t.createdAt)],
);

export const courseReviews = pgTable(
  'course_reviews',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id),
    rating: integer('rating').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    status: reviewStatus('status').notNull().default('VISIBLE'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('course_reviews_uq').on(t.offeringId, t.userId)],
);

export const certificates = pgTable(
  'certificates',
  {
    id: id(),
    offeringId: uuid('offering_id').notNull().references(() => offerings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id),
    serial: text('serial').notNull().unique(),
    completionPercent: integer('completion_percent').notNull(),
    marksPercent: pct('marks_percent'),
    issuedAt: ts('issued_at').notNull().defaultNow(),
    revokedAt: ts('revoked_at'),
    revokeReason: text('revoke_reason'),
  },
  (t) => [uniqueIndex('certificates_uq').on(t.offeringId, t.userId)],
);

// ─────────────────────────────── Platform ───────────────────────────────
/** Append-only. No update/delete endpoints exist for audit records. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    actorId: uuid('actor_id'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_entity_idx').on(t.entityType, t.entityId), index('audit_actor_idx').on(t.actorId, t.createdAt), index('audit_created_idx').on(t.createdAt)],
);

export const systemSettings = pgTable(
  'system_settings',
  {
    id: id(),
    institutionId: uuid('institution_id').notNull().references(() => institutions.id),
    key: text('key').notNull(),
    value: jsonb('value').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('system_settings_uq').on(t.institutionId, t.key)],
);

// ─────────────────────────────── Relations (for db.query) ───────────────────────────────
export const usersRelations = relations(users, ({ one, many }) => ({
  department: one(departments, { fields: [users.departmentId], references: [departments.id] }),
  program: one(programs, { fields: [users.programId], references: [programs.id] }),
  division: one(divisions, { fields: [users.divisionId], references: [divisions.id] }),
  batch: one(batches, { fields: [users.batchId], references: [batches.id] }),
  roles: many(userRoles),
}));
export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, { fields: [userRoles.userId], references: [users.id] }),
  role: one(roles, { fields: [userRoles.roleId], references: [roles.id] }),
}));
export const rolesRelations = relations(roles, ({ many }) => ({ permissions: many(rolePermissions), users: many(userRoles) }));
export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, { fields: [rolePermissions.roleId], references: [roles.id] }),
  permission: one(permissions, { fields: [rolePermissions.permissionId], references: [permissions.id] }),
}));
export const departmentsRelations = relations(departments, ({ many }) => ({ programs: many(programs) }));
export const programsRelations = relations(programs, ({ one, many }) => ({
  department: one(departments, { fields: [programs.departmentId], references: [departments.id] }),
  divisions: many(divisions),
}));
export const divisionsRelations = relations(divisions, ({ one, many }) => ({
  program: one(programs, { fields: [divisions.programId], references: [programs.id] }),
  batches: many(batches),
}));
export const batchesRelations = relations(batches, ({ one }) => ({
  division: one(divisions, { fields: [batches.divisionId], references: [divisions.id] }),
}));
export const academicYearsRelations = relations(academicYears, ({ many }) => ({ semesters: many(semesters) }));
export const semestersRelations = relations(semesters, ({ one }) => ({
  academicYear: one(academicYears, { fields: [semesters.academicYearId], references: [academicYears.id] }),
}));
export const coursesRelations = relations(courses, ({ one, many }) => ({
  department: one(departments, { fields: [courses.departmentId], references: [departments.id] }),
  offerings: many(offerings),
}));
export const offeringsRelations = relations(offerings, ({ one, many }) => ({
  course: one(courses, { fields: [offerings.courseId], references: [courses.id] }),
  semester: one(semesters, { fields: [offerings.semesterId], references: [semesters.id] }),
  program: one(programs, { fields: [offerings.programId], references: [programs.id] }),
  division: one(divisions, { fields: [offerings.divisionId], references: [divisions.id] }),
  batch: one(batches, { fields: [offerings.batchId], references: [batches.id] }),
  scheme: one(assessmentSchemes, { fields: [offerings.assessmentSchemeId], references: [assessmentSchemes.id] }),
  staff: many(courseStaff),
  enrollments: many(enrollments),
  units: many(units),
}));
export const courseStaffRelations = relations(courseStaff, ({ one }) => ({
  offering: one(offerings, { fields: [courseStaff.offeringId], references: [offerings.id] }),
  user: one(users, { fields: [courseStaff.userId], references: [users.id] }),
}));
export const enrollmentsRelations = relations(enrollments, ({ one }) => ({
  offering: one(offerings, { fields: [enrollments.offeringId], references: [offerings.id] }),
  user: one(users, { fields: [enrollments.userId], references: [users.id] }),
}));
export const unitsRelations = relations(units, ({ one, many }) => ({
  offering: one(offerings, { fields: [units.offeringId], references: [offerings.id] }),
  materials: many(materials),
}));
export const materialsRelations = relations(materials, ({ one }) => ({
  unit: one(units, { fields: [materials.unitId], references: [units.id] }),
  file: one(files, { fields: [materials.fileId], references: [files.id] }),
}));
export const assessmentSchemesRelations = relations(assessmentSchemes, ({ many }) => ({ components: many(assessmentComponents) }));
export const assessmentComponentsRelations = relations(assessmentComponents, ({ one }) => ({
  scheme: one(assessmentSchemes, { fields: [assessmentComponents.schemeId], references: [assessmentSchemes.id] }),
}));
export const assignmentsRelations = relations(assignments, ({ one, many }) => ({
  offering: one(offerings, { fields: [assignments.offeringId], references: [offerings.id] }),
  unit: one(units, { fields: [assignments.unitId], references: [units.id] }),
  questions: many(assignmentQuestions),
  rubric: many(rubricCriteria),
  submissions: many(submissions),
}));
export const assignmentQuestionsRelations = relations(assignmentQuestions, ({ one }) => ({
  assignment: one(assignments, { fields: [assignmentQuestions.assignmentId], references: [assignments.id] }),
}));
export const rubricCriteriaRelations = relations(rubricCriteria, ({ one }) => ({
  assignment: one(assignments, { fields: [rubricCriteria.assignmentId], references: [assignments.id] }),
}));
export const submissionsRelations = relations(submissions, ({ one, many }) => ({
  assignment: one(assignments, { fields: [submissions.assignmentId], references: [assignments.id] }),
  student: one(users, { fields: [submissions.studentId], references: [users.id] }),
  attempts: many(submissionAttempts),
  evaluations: many(evaluations),
}));
export const submissionAttemptsRelations = relations(submissionAttempts, ({ one, many }) => ({
  submission: one(submissions, { fields: [submissionAttempts.submissionId], references: [submissions.id] }),
  files: many(submissionFiles),
}));
export const submissionFilesRelations = relations(submissionFiles, ({ one }) => ({
  attempt: one(submissionAttempts, { fields: [submissionFiles.attemptId], references: [submissionAttempts.id] }),
  file: one(files, { fields: [submissionFiles.fileId], references: [files.id] }),
}));
export const evaluationsRelations = relations(evaluations, ({ one, many }) => ({
  submission: one(submissions, { fields: [evaluations.submissionId], references: [submissions.id] }),
  attempt: one(submissionAttempts, { fields: [evaluations.attemptId], references: [submissionAttempts.id] }),
  evaluator: one(users, { fields: [evaluations.evaluatorId], references: [users.id] }),
  criteria: many(evaluationCriteria),
  history: many(gradeHistory),
}));
export const evaluationCriteriaRelations = relations(evaluationCriteria, ({ one }) => ({
  evaluation: one(evaluations, { fields: [evaluationCriteria.evaluationId], references: [evaluations.id] }),
}));
export const gradeHistoryRelations = relations(gradeHistory, ({ one }) => ({
  evaluation: one(evaluations, { fields: [gradeHistory.evaluationId], references: [evaluations.id] }),
}));
export const quizzesRelations = relations(quizzes, ({ many }) => ({ questions: many(quizQuestions), attempts: many(quizAttempts) }));
export const quizQuestionsRelations = relations(quizQuestions, ({ one }) => ({ quiz: one(quizzes, { fields: [quizQuestions.quizId], references: [quizzes.id] }) }));
export const quizAttemptsRelations = relations(quizAttempts, ({ one, many }) => ({
  quiz: one(quizzes, { fields: [quizAttempts.quizId], references: [quizzes.id] }),
  answers: many(quizAnswers),
}));
export const quizAnswersRelations = relations(quizAnswers, ({ one }) => ({
  attempt: one(quizAttempts, { fields: [quizAnswers.attemptId], references: [quizAttempts.id] }),
}));
export const discussionThreadsRelations = relations(discussionThreads, ({ one, many }) => ({
  author: one(users, { fields: [discussionThreads.authorId], references: [users.id] }),
  posts: many(discussionPosts),
}));
export const discussionPostsRelations = relations(discussionPosts, ({ one }) => ({
  thread: one(discussionThreads, { fields: [discussionPosts.threadId], references: [discussionThreads.id] }),
  author: one(users, { fields: [discussionPosts.authorId], references: [users.id] }),
}));
