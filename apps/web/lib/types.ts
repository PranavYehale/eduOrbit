export interface Me {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  registrationNo: string | null;
  rollNo: string | null;
  employeeId: string | null;
  currentSemesterNo: number | null;
  avatarFileId: string | null;
  department: { id: string; name: string; code: string } | null;
  program: { id: string; name: string; code: string } | null;
  division: { id: string; name: string } | null;
  batch: { id: string; name: string } | null;
  roles: string[];
  permissions: string[];
  landing: string;
  csrfToken: string;
  lastLoginAt: string | null;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface Tally {
  done: number;
  total: number;
}
export interface Progress {
  offeringId: string;
  video: Tally;
  material: Tally;
  assignment: Tally;
  quiz: Tally;
  webinar: Tally;
  done: number;
  total: number;
  percent: number | null;
}
export interface OfferingAccess {
  canView: boolean;
  canManage: boolean;
  canAdminister: boolean;
  canEvaluateAll: boolean;
  isEvaluator: boolean;
  isLearner: boolean;
  isOverseer: boolean;
  staffRoles: string[];
  enrollmentStatus: string | null;
}
export interface Offering {
  id: string;
  courseId: string;
  semesterId: string;
  title: string;
  description: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  enrollmentMode: string;
  listedInCatalog: boolean;
  capacity: number | null;
  startDate: string | null;
  endDate: string | null;
  learningOutcomes: string[];
  prerequisites: string | null;
  usefulLinks: { title: string; url: string }[];
  imageFileId: string | null;
  joinCode?: string | null;
  joinCodeExpiresAt?: string | null;
  certificateEnabled: boolean;
  certificateMinCompletion: number;
  certificateMinPercent: number | null;
  assessmentSchemeId: string | null;
  programId: string | null;
  divisionId: string | null;
  batchId: string | null;
  course: { code: string; title: string; type: string; credits: number; departmentId: string; departmentCode: string };
  semester: { name: string; number: number; isCurrent: boolean; academicYear: string; marksLocked: boolean };
  studentCount: number;
  pendingCount: number;
  rating: number | null;
  ratingCount: number;
  instructors?: { name: string; role: string }[];
  progress?: Progress | null;
  enrollmentStatus?: string | null;
  isFull?: boolean;
}
export interface OfferingDetail extends Offering {
  staff: { id: string; userId: string; name: string; email?: string; role: string }[];
  scheme: { id: string; name: string; version: number; totalMarks: number } | null;
  access: OfferingAccess;
  preview: boolean;
}
export interface FileRef {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
}
export interface Question {
  id: string;
  position?: number;
  number?: number;
  type: string;
  prompt: string;
  options?: { id: string; text: string }[] | null;
  pairs?: { left: string; right: string }[] | null;
  matchLeft?: string[];
  matchRight?: string[];
  correct?: unknown;
  marks: number;
  negativeMarks: number;
}
export interface RubricCriterion {
  id: string;
  title: string;
  description: string | null;
  maxMarks: number;
  position: number;
}
export interface Assignment {
  id: string;
  offeringId: string;
  unitId: string | null;
  title: string;
  instructions: string | null;
  kind: string;
  status: string;
  maxMarks: number;
  startAt: string | null;
  dueAt: string;
  gracePeriodMinutes: number;
  latePolicy: string;
  latePenaltyPercent: number;
  closeAt: string | null;
  maxAttempts: number;
  allowFileUpload: boolean;
  allowTextAnswer: boolean;
  allowedExtensions: string[];
  maxFileSizeMb: number;
  maxFiles: number;
  isRequired: boolean;
  isGroup: boolean;
  requiresModeration: boolean;
  defaultEvaluatorId: string | null;
  assessmentComponentId: string | null;
  programmingConfig?: {
    language: string;
    starterCode?: string;
    testCases?: { input?: string; expected?: string; description?: string }[];
  } | null;
  unitTitle: string | null;
  component: { id: string; key: string; name: string } | null;
  offering: { id: string; title: string; courseCode: string; status: string };
  questions: Question[];
  rubric: RubricCriterion[];
  access: { canManage: boolean; canEvaluateAll: boolean; isEvaluator: boolean; isLearner: boolean; isOverseer: boolean };
}
export interface Attempt {
  id: string;
  attemptNo: number;
  isFinal?: boolean;
  textAnswer: string | null;
  answers: Record<string, unknown> | null;
  isLate: boolean;
  lateMinutes: number;
  submittedAt: string | null;
  receiptCode: string | null;
  contentHash: string | null;
  files: FileRef[];
  updatedAt?: string;
}
export interface Scheme {
  id: string;
  name: string;
  version: number;
  description: string | null;
  patternLabel: string | null;
  courseType: string | null;
  totalMarks: number;
  passingPercent: number | null;
  roundTo: number;
  isActive: boolean;
  usedBy: number;
  createdAt: string;
  components: { id: string; key: string; name: string; category: string; weight: number; aggregation: string; bestN: number | null; position: number }[];
}
export interface Structure {
  departments: { id: string; name: string; code: string }[];
  programs: { id: string; departmentId: string; name: string; code: string; durationYears: number }[];
  divisions: { id: string; programId: string; name: string; yearOfStudy: number }[];
  batches: { id: string; divisionId: string; name: string }[];
  academicYears: { id: string; label: string; startDate: string; endDate: string; isCurrent: boolean }[];
  semesters: { id: string; academicYearId: string; number: number; name: string; startDate: string; endDate: string; isCurrent: boolean; marksLockedAt: string | null }[];
}
