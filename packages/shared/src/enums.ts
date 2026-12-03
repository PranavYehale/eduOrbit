export const SUBMISSION_STATUSES = [
  'NOT_STARTED',
  'DRAFT',
  'SUBMITTED',
  'SUBMITTED_LATE',
  'UNDER_EVALUATION',
  'RETURNED',
  'RESUBMITTED',
  'EVALUATED',
  'PUBLISHED',
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  NOT_STARTED: 'Not started',
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  SUBMITTED_LATE: 'Submitted late',
  UNDER_EVALUATION: 'Under evaluation',
  RETURNED: 'Returned for revision',
  RESUBMITTED: 'Resubmitted',
  EVALUATED: 'Evaluated',
  PUBLISHED: 'Marks published',
};

export const ASSIGNMENT_KINDS = [
  'SUBJECTIVE',
  'FILE_UPLOAD',
  'TEXT',
  'QUESTION_SET',
  'PROGRAMMING',
  'LAB',
  'PROJECT',
  'CIE',
] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];
export const ASSIGNMENT_KIND_LABELS: Record<AssignmentKind, string> = {
  SUBJECTIVE: 'Subjective',
  FILE_UPLOAD: 'File upload',
  TEXT: 'Text answer',
  QUESTION_SET: 'Question set (MCQ / short answer / mixed)',
  PROGRAMMING: 'Programming / hands-on',
  LAB: 'Lab assignment',
  PROJECT: 'Project submission',
  CIE: 'CIE / internal assessment activity',
};

export const QUESTION_TYPES = [
  'MCQ_SINGLE',
  'MCQ_MULTI',
  'TRUE_FALSE',
  'FILL_BLANK',
  'SINGLE_WORD',
  'NUMERIC',
  'MATCH',
  'SHORT_ANSWER',
  'LONG_ANSWER',
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  MCQ_SINGLE: 'MCQ (single answer)',
  MCQ_MULTI: 'Multiple select',
  TRUE_FALSE: 'True / False',
  FILL_BLANK: 'Fill in the blank',
  SINGLE_WORD: 'Single-word answer',
  NUMERIC: 'Numerical answer',
  MATCH: 'Match the pairs',
  SHORT_ANSWER: 'Short answer',
  LONG_ANSWER: 'Long answer',
};
/** Question types the server can grade automatically. */
export const AUTO_GRADED_TYPES: QuestionType[] = [
  'MCQ_SINGLE',
  'MCQ_MULTI',
  'TRUE_FALSE',
  'FILL_BLANK',
  'SINGLE_WORD',
  'NUMERIC',
  'MATCH',
];

export const ASSIGNMENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED'] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const LATE_POLICIES = ['DISALLOW', 'ALLOW', 'ALLOW_WITH_PENALTY'] as const;
export type LatePolicy = (typeof LATE_POLICIES)[number];

export const EVALUATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
  'PUBLISHED',
] as const;
export type EvaluationStatus = (typeof EVALUATION_STATUSES)[number];

export const ENROLLMENT_STATUSES = [
  'PENDING',
  'APPROVED',
  'ACTIVE',
  'REJECTED',
  'WITHDRAWN',
  'COMPLETED',
] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const ENROLLMENT_MODES = ['OPEN', 'APPROVAL', 'CODE_ONLY', 'ADMIN_ONLY'] as const;
export type EnrollmentMode = (typeof ENROLLMENT_MODES)[number];

export const OFFERING_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const COURSE_TYPES = ['THEORY', 'PRACTICAL', 'LAB', 'PROJECT', 'ACTIVITY'] as const;
export type CourseType = (typeof COURSE_TYPES)[number];

export const MATERIAL_KINDS = ['FILE', 'LINK', 'VIDEO', 'NOTE'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const COMPONENT_CATEGORIES = [
  'ASSIGNMENT',
  'UNIT_TEST',
  'QUIZ',
  'PRACTICAL',
  'CASE_STUDY',
  'PRESENTATION',
  'PROJECT',
  'OTHER',
] as const;
export type ComponentCategory = (typeof COMPONENT_CATEGORIES)[number];

export const AGGREGATIONS = ['AVERAGE', 'BEST_N', 'SUM'] as const;
export type Aggregation = (typeof AGGREGATIONS)[number];

export const EVENT_TYPES = [
  'LECTURE',
  'WEBINAR',
  'EXAM',
  'DEADLINE',
  'HOLIDAY',
  'EVENT',
  'PERSONAL',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const SESSION_TYPES = ['LECTURE', 'WEBINAR', 'LAB', 'TUTORIAL'] as const;

export const ANNOUNCEMENT_AUDIENCES = ['ALL', 'STUDENTS', 'FACULTY', 'COURSE'] as const;

/** Default upload policy for materials when not overridden. */
export const DEFAULT_MATERIAL_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'md', 'png', 'jpg', 'jpeg',
  'gif', 'webp', 'zip', 'mp4', 'webm', 'c', 'cpp', 'java', 'py', 'js', 'ts', 'ipynb', 'csv',
];
