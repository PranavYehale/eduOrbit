import { z } from 'zod';
import {
  AGGREGATIONS,
  ANNOUNCEMENT_AUDIENCES,
  ASSIGNMENT_KINDS,
  COMPONENT_CATEGORIES,
  COURSE_TYPES,
  ENROLLMENT_MODES,
  EVENT_TYPES,
  LATE_POLICIES,
  MATERIAL_KINDS,
  QUESTION_TYPES,
  SESSION_TYPES,
} from './enums';
import { COURSE_STAFF_ROLES, ROLE_KEYS } from './roles';

const trimmed = (min = 1, max = 200) => z.string().trim().min(min).max(max);
const optionalText = (max = 5000) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v ?? null));
const isoDate = z.coerce.date();
// Order matters: z.coerce.date() would turn null into 1970-01-01, so match ''/null first.
const optionalDate = z
  .union([z.literal(''), z.null(), z.coerce.date()])
  .optional()
  .transform((v) => (v === '' || v == null ? null : v));
const uuid = z.string().uuid();
const optionalUuid = z
  .union([z.string().uuid(), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' || v == null ? null : v));
const marks = z.coerce.number().min(0).max(10000).multipleOf(0.01);

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number');

/* ---------------- Common ---------------- */
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  sort: z.string().trim().max(40).optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
});
export type PaginationQuery = z.infer<typeof paginationQuery>;
export const reorderSchema = z.object({ ids: z.array(uuid).min(1).max(500) });

/* ---------------- Auth ---------------- */
export const loginSchema = z.object({
  identifier: trimmed(3, 254),
  password: z.string().min(1).max(128),
});
export const forgotPasswordSchema = z.object({ email: z.string().trim().email().max(254) });
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});
export const updateProfileSchema = z.object({
  firstName: trimmed(1, 80),
  lastName: trimmed(1, 80),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number')
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  rollNo: optionalText(30),
  avatarFileId: optionalUuid,
});

/* ---------------- Users ---------------- */
export const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  firstName: trimmed(1, 80),
  lastName: trimmed(1, 80),
  roles: z.array(z.enum(ROLE_KEYS)).min(1),
  password: passwordSchema.optional(),
  phone: optionalText(20),
  registrationNo: optionalText(40),
  rollNo: optionalText(30),
  employeeId: optionalText(40),
  departmentId: optionalUuid,
  programId: optionalUuid,
  divisionId: optionalUuid,
  batchId: optionalUuid,
  currentSemesterNo: z.coerce.number().int().min(1).max(12).optional().nullable(),
});
export const updateUserSchema = createUserSchema
  .omit({ password: true })
  .partial()
  .extend({ status: z.enum(['ACTIVE', 'INACTIVE', 'PENDING']).optional() });
export const importUsersSchema = z.object({
  csv: z.string().min(1).max(2_000_000),
  defaultRole: z.enum(ROLE_KEYS).default('STUDENT'),
  dryRun: z.boolean().default(true),
});

/* ---------------- Academic structure ---------------- */
export const departmentSchema = z.object({ name: trimmed(2, 120), code: trimmed(1, 20) });
export const programSchema = z.object({
  departmentId: uuid,
  name: trimmed(2, 120),
  code: trimmed(1, 20),
  durationYears: z.coerce.number().int().min(1).max(6).default(4),
});
export const academicYearSchema = z
  .object({
    label: trimmed(4, 20),
    startDate: isoDate,
    endDate: isoDate,
    isCurrent: z.boolean().default(false),
  })
  .refine((v) => v.endDate > v.startDate, { message: 'End date must be after start date', path: ['endDate'] });
export const semesterSchema = z
  .object({
    academicYearId: uuid,
    number: z.coerce.number().int().min(1).max(12),
    name: trimmed(1, 60),
    startDate: isoDate,
    endDate: isoDate,
    isCurrent: z.boolean().default(false),
  })
  .refine((v) => v.endDate > v.startDate, { message: 'End date must be after start date', path: ['endDate'] });
export const divisionSchema = z.object({ programId: uuid, name: trimmed(1, 30), yearOfStudy: z.coerce.number().int().min(1).max(6).default(1) });
export const batchSchema = z.object({ divisionId: uuid, name: trimmed(1, 30) });

/* ---------------- Courses ---------------- */
export const courseSchema = z.object({
  departmentId: uuid,
  code: trimmed(2, 30),
  title: trimmed(2, 200),
  description: optionalText(5000),
  credits: z.coerce.number().min(0).max(30).default(3),
  courseType: z.enum(COURSE_TYPES).default('THEORY'),
  patternVersion: optionalText(30),
});
export const offeringSchema = z.object({
  courseId: uuid,
  semesterId: uuid,
  programId: optionalUuid,
  divisionId: optionalUuid,
  batchId: optionalUuid,
  title: trimmed(2, 200),
  description: optionalText(5000),
  enrollmentMode: z.enum(ENROLLMENT_MODES).default('CODE_ONLY'),
  listedInCatalog: z.boolean().default(false),
  capacity: z.coerce.number().int().min(1).max(5000).optional().nullable(),
  startDate: optionalDate,
  endDate: optionalDate,
  learningOutcomes: z.array(trimmed(2, 500)).max(30).default([]),
  prerequisites: optionalText(2000),
  usefulLinks: z.array(z.object({ title: trimmed(1, 120), url: z.string().url().max(1000) })).max(20).default([]),
  certificateEnabled: z.boolean().default(true),
  certificateMinCompletion: z.coerce.number().int().min(1).max(100).default(80),
  certificateMinPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  assessmentSchemeId: optionalUuid,
});
export const updateOfferingSchema = offeringSchema.omit({ courseId: true, semesterId: true }).partial();
export const staffSchema = z.object({ userId: uuid, role: z.enum(COURSE_STAFF_ROLES) });
export const joinCodeSchema = z.object({ expiresInDays: z.coerce.number().int().min(1).max(365).default(14) });
export const joinCourseSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,10}$/, 'Invalid class code') });
export const enrollStudentsSchema = z.object({
  identifiers: z.array(trimmed(1, 254)).min(1).max(1000),
});
export const decideEnrollmentSchema = z.object({ status: z.enum(['ACTIVE', 'REJECTED', 'WITHDRAWN', 'COMPLETED']) });

/* ---------------- Content ---------------- */
export const unitSchema = z.object({
  title: trimmed(1, 200),
  description: optionalText(3000),
  releaseAt: optionalDate,
});
export const materialSchema = z
  .object({
    unitId: optionalUuid,
    title: trimmed(1, 200),
    description: optionalText(3000),
    kind: z.enum(MATERIAL_KINDS),
    fileId: optionalUuid,
    url: z.string().trim().url().max(2000).optional().nullable().or(z.literal('').transform(() => null)),
    body: optionalText(50000),
    isDownloadable: z.boolean().default(true),
    isRequired: z.boolean().default(true),
    releaseAt: optionalDate,
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'FILE' && !v.fileId) ctx.addIssue({ code: 'custom', path: ['fileId'], message: 'Upload a file' });
    if ((v.kind === 'LINK' || v.kind === 'VIDEO') && !v.url && !v.fileId)
      ctx.addIssue({ code: 'custom', path: ['url'], message: 'Provide a URL' });
    if (v.kind === 'NOTE' && !v.body) ctx.addIssue({ code: 'custom', path: ['body'], message: 'Write the note' });
  });

/* ---------------- Assignments ---------------- */
export const questionOptionSchema = z.object({ id: trimmed(1, 20), text: trimmed(1, 1000) });
export const matchPairSchema = z.object({ left: trimmed(1, 300), right: trimmed(1, 300) });
export const questionSchema = z
  .object({
    id: z.string().uuid().optional(),
    type: z.enum(QUESTION_TYPES),
    prompt: trimmed(1, 10000),
    options: z.array(questionOptionSchema).max(10).optional().nullable(),
    pairs: z.array(matchPairSchema).max(12).optional().nullable(),
    /** MCQ_SINGLE: option id. MCQ_MULTI: option ids. TRUE_FALSE: boolean.
     *  FILL_BLANK/SINGLE_WORD: accepted strings. NUMERIC: {value,tolerance}. MATCH: implied by pairs. */
    correct: z.unknown().optional(),
    marks: marks,
    negativeMarks: marks.default(0),
  })
  .superRefine((q, ctx) => {
    const err = validateQuestionAnswerKey(q);
    if (err) ctx.addIssue({ code: 'custom', path: ['correct'], message: err });
  });
export type QuestionInput = z.infer<typeof questionSchema>;

export function validateQuestionAnswerKey(q: {
  type: string;
  options?: { id: string }[] | null;
  pairs?: unknown[] | null;
  correct?: unknown;
}): string | null {
  const ids = new Set((q.options ?? []).map((o) => o.id));
  switch (q.type) {
    case 'MCQ_SINGLE':
      if ((q.options?.length ?? 0) < 2) return 'Add at least two options';
      if (typeof q.correct !== 'string' || !ids.has(q.correct)) return 'Select the correct option';
      return null;
    case 'MCQ_MULTI':
      if ((q.options?.length ?? 0) < 2) return 'Add at least two options';
      if (!Array.isArray(q.correct) || q.correct.length === 0 || !q.correct.every((c) => ids.has(c)))
        return 'Select one or more correct options';
      return null;
    case 'TRUE_FALSE':
      return typeof q.correct === 'boolean' ? null : 'Choose true or false';
    case 'FILL_BLANK':
    case 'SINGLE_WORD':
      return Array.isArray(q.correct) && q.correct.length > 0 && q.correct.every((c) => typeof c === 'string' && c.trim())
        ? null
        : 'Provide at least one accepted answer';
    case 'NUMERIC': {
      const c = q.correct as { value?: unknown; tolerance?: unknown } | undefined;
      return c && typeof c.value === 'number' && (c.tolerance === undefined || typeof c.tolerance === 'number')
        ? null
        : 'Provide the numeric answer';
    }
    case 'MATCH':
      return (q.pairs?.length ?? 0) >= 2 ? null : 'Add at least two pairs';
    default:
      return null;
  }
}

export const rubricCriterionSchema = z.object({
  id: z.string().uuid().optional(),
  title: trimmed(1, 200),
  description: optionalText(1000),
  maxMarks: marks.refine((v) => v > 0, 'Must be greater than zero'),
});

export const programmingTestCaseSchema = z.object({
  input: z.string().optional().default(''),
  expected: z.string().optional().default(''),
  description: z.string().optional(),
});
export type ProgrammingTestCase = z.infer<typeof programmingTestCaseSchema>;

export const programmingConfigSchema = z.object({
  language: z.string().default('python'),
  starterCode: z.string().optional().default(''),
  testCases: z.array(programmingTestCaseSchema).max(50).default([]),
});
export type ProgrammingConfig = z.infer<typeof programmingConfigSchema>;

export const assignmentBaseSchema = z.object({
  unitId: optionalUuid,
  title: trimmed(2, 200),
  instructions: optionalText(50000),
  kind: z.enum(ASSIGNMENT_KINDS).default('SUBJECTIVE'),
  maxMarks: marks.refine((v) => v > 0, 'Must be greater than zero'),
  startAt: optionalDate,
  dueAt: isoDate,
  gracePeriodMinutes: z.coerce.number().int().min(0).max(10080).default(0),
  latePolicy: z.enum(LATE_POLICIES).default('ALLOW'),
  latePenaltyPercent: z.coerce.number().min(0).max(100).default(0),
  closeAt: optionalDate,
  maxAttempts: z.coerce.number().int().min(1).max(20).default(1),
  allowFileUpload: z.boolean().default(true),
  allowTextAnswer: z.boolean().default(true),
  allowedExtensions: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9]{1,10}$/)).max(30).default(['pdf', 'docx', 'zip']),
  maxFileSizeMb: z.coerce.number().int().min(1).max(200).default(10),
  maxFiles: z.coerce.number().int().min(1).max(20).default(3),
  isRequired: z.boolean().default(true),
  isGroup: z.boolean().default(false),
  requiresModeration: z.boolean().default(false),
  defaultEvaluatorId: optionalUuid,
  assessmentComponentId: optionalUuid,
  programmingConfig: programmingConfigSchema.optional().nullable(),
  questions: z.array(questionSchema).max(200).default([]),
  rubric: z.array(rubricCriterionSchema).max(20).default([]),
});
export function assignmentRefinements(v: Partial<z.infer<typeof assignmentBaseSchema>>, ctx: z.RefinementCtx) {
  if (v.startAt && v.dueAt && v.startAt >= v.dueAt)
    ctx.addIssue({ code: 'custom', path: ['dueAt'], message: 'Due date must be after start date' });
  if (v.closeAt && v.dueAt && v.closeAt < v.dueAt)
    ctx.addIssue({ code: 'custom', path: ['closeAt'], message: 'Hard close must be on or after the due date' });
  if (v.maxMarks != null) {
    const qTotal = (v.questions ?? []).reduce((s, q) => s + q.marks, 0);
    if (qTotal > v.maxMarks + 1e-9)
      ctx.addIssue({ code: 'custom', path: ['questions'], message: `Question marks (${qTotal}) exceed maximum marks (${v.maxMarks})` });
    const rTotal = (v.rubric ?? []).reduce((s, c) => s + c.maxMarks, 0);
    if ((v.rubric ?? []).length && Math.abs(rTotal - v.maxMarks) > 1e-9)
      ctx.addIssue({ code: 'custom', path: ['rubric'], message: `Rubric criteria must add up to maximum marks (${rTotal} ≠ ${v.maxMarks})` });
  }
  if (v.allowFileUpload === false && v.allowTextAnswer === false && !(v.questions ?? []).length && v.kind !== 'PROGRAMMING')
    ctx.addIssue({ code: 'custom', path: ['allowTextAnswer'], message: 'Allow a file, a text answer, or add questions' });
}
export const assignmentSchema = assignmentBaseSchema.superRefine(assignmentRefinements);
export type AssignmentInput = z.infer<typeof assignmentSchema>;

export const saveSubmissionSchema = z.object({
  textAnswer: optionalText(100000),
  answers: z.record(z.string(), z.unknown()).optional().nullable(),
  fileIds: z.array(uuid).max(20).default([]),
});
export const evaluationSchema = z.object({
  criteria: z
    .array(z.object({ criterionId: uuid, awarded: marks, comment: optionalText(2000) }))
    .default([]),
  questionMarks: z.record(z.string().uuid(), marks).default({}),
  awardedMarks: marks.optional().nullable(),
  feedback: optionalText(20000),
  applyLatePenalty: z.boolean().default(true),
  reason: optionalText(500),
});
export const moderationSchema = z.object({ decision: z.enum(['APPROVE', 'REJECT']), note: optionalText(2000) });
export const returnSubmissionSchema = z.object({ note: trimmed(3, 2000) });
export const assignEvaluatorSchema = z.object({ evaluatorId: uuid, submissionIds: z.array(uuid).min(1).max(1000) });
export const reopenSchema = z.object({ reason: trimmed(5, 500) });

/* ---------------- Assessment schemes ---------------- */
export const componentSchema = z.object({
  key: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{1,20}$/),
  name: trimmed(1, 120),
  category: z.enum(COMPONENT_CATEGORIES),
  weight: marks.refine((v) => v > 0, 'Weight must be positive'),
  aggregation: z.enum(AGGREGATIONS).default('AVERAGE'),
  bestN: z.coerce.number().int().min(1).max(50).optional().nullable(),
});
export const assessmentSchemeSchema = z
  .object({
    name: trimmed(2, 120),
    description: optionalText(2000),
    patternLabel: optionalText(60),
    courseType: z.enum(COURSE_TYPES).optional().nullable(),
    programId: optionalUuid,
    totalMarks: marks.refine((v) => v > 0),
    passingPercent: z.coerce.number().min(0).max(100).optional().nullable(),
    roundTo: z.coerce.number().int().min(0).max(2).default(0),
    components: z.array(componentSchema).min(1).max(20),
  })
  .superRefine((v, ctx) => {
    const sum = v.components.reduce((s, c) => s + c.weight, 0);
    if (Math.abs(sum - v.totalMarks) > 1e-6)
      ctx.addIssue({ code: 'custom', path: ['components'], message: `Component weights (${sum}) must add up to total marks (${v.totalMarks})` });
    const keys = new Set<string>();
    v.components.forEach((c, i) => {
      if (keys.has(c.key)) ctx.addIssue({ code: 'custom', path: ['components', i, 'key'], message: 'Duplicate key' });
      keys.add(c.key);
      if (c.aggregation === 'BEST_N' && !c.bestN)
        ctx.addIssue({ code: 'custom', path: ['components', i, 'bestN'], message: 'Set N for best-of-N' });
    });
  });
export const manualMarksSchema = z.object({
  componentId: uuid,
  title: trimmed(1, 120),
  maximum: marks.refine((v) => v > 0),
  entries: z.array(z.object({ studentId: uuid, obtained: marks.nullable() })).min(1).max(2000),
});

/* ---------------- Communication & activities ---------------- */
export const announcementSchema = z.object({
  offeringId: optionalUuid,
  title: trimmed(2, 200),
  body: trimmed(1, 20000),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES).default('ALL'),
  isPinned: z.boolean().default(false),
  publish: z.boolean().default(true),
  expiresAt: optionalDate,
});
export const calendarEventSchema = z
  .object({
    offeringId: optionalUuid,
    title: trimmed(1, 200),
    description: optionalText(3000),
    type: z.enum(EVENT_TYPES).default('PERSONAL'),
    startAt: isoDate,
    endAt: isoDate,
    allDay: z.boolean().default(false),
  })
  .refine((v) => v.endAt >= v.startAt, { path: ['endAt'], message: 'End must be after start' });
export const webinarSchema = z
  .object({
    title: trimmed(2, 200),
    description: optionalText(3000),
    type: z.enum(SESSION_TYPES).default('LECTURE'),
    startAt: isoDate,
    endAt: isoDate,
    meetingUrl: z.string().url().max(1000).optional().nullable().or(z.literal('').transform(() => null)),
    recordingUrl: z.string().url().max(1000).optional().nullable().or(z.literal('').transform(() => null)),
  })
  .refine((v) => v.endAt > v.startAt, { path: ['endAt'], message: 'End must be after start' });
export const webinarStatusSchema = z.object({ status: z.enum(['SCHEDULED', 'CANCELLED', 'COMPLETED']) });
export const attendanceSchema = z.object({ attendedUserIds: z.array(uuid).max(5000) });
export const threadSchema = z.object({ offeringId: uuid, title: trimmed(3, 200), body: trimmed(1, 20000) });
export const postSchema = z.object({ body: trimmed(1, 20000) });
export const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: trimmed(2, 150),
  body: optionalText(5000),
});

/* ---------------- Quizzes ---------------- */
export const quizSchema = z
  .object({
    title: trimmed(2, 200),
    instructions: optionalText(10000),
    durationMinutes: z.coerce.number().int().min(1).max(600),
    startAt: isoDate,
    endAt: isoDate,
    maxAttempts: z.coerce.number().int().min(1).max(10).default(1),
    shuffleQuestions: z.boolean().default(true),
    shuffleOptions: z.boolean().default(true),
    showResultsImmediately: z.boolean().default(false),
    assessmentComponentId: optionalUuid,
    questions: z.array(questionSchema).min(1).max(200),
  })
  .refine((v) => v.endAt > v.startAt, { path: ['endAt'], message: 'Window end must be after start' });
export const quizAnswerSchema = z.object({
  questionId: uuid,
  answer: z.unknown(),
  flagged: z.boolean().optional(),
});
