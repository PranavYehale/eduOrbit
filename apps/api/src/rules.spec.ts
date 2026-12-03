import {
  applyLatePenalty,
  assessmentSchemeSchema,
  assignmentSchema,
  computeComponent,
  computeScheme,
  gradeAll,
  gradeQuestion,
  landingPathFor,
  passwordSchema,
  validateQuestionAnswerKey,
} from '@eduorbit/shared';
import { eligibility } from './assignments/submissions.service';
import { parseCsv, csvCell } from './users/csv';
import { extensionOf, safeDisplayName, validateFileContent } from './files/file-validation';

const H = 3600_000;
const base = (o: Partial<Parameters<typeof eligibility>[0]> = {}) => ({
  status: 'PUBLISHED' as const,
  startAt: null,
  dueAt: new Date('2026-10-10T17:30:00Z'),
  gracePeriodMinutes: 0,
  latePolicy: 'ALLOW' as const,
  closeAt: null,
  maxAttempts: 1,
  ...o,
});

describe('Submission deadline & attempt rules', () => {
  const due = new Date('2026-10-10T17:30:00Z');
  it('accepts on-time first submission', () => {
    const e = eligibility(base(), null, new Date(due.getTime() - H));
    expect(e.canSubmit).toBe(true);
    expect(e.isLateNow).toBe(false);
  });
  it('marks submissions after due (beyond grace) as late when late allowed', () => {
    const e = eligibility(base({ gracePeriodMinutes: 30 }), null, new Date(due.getTime() + 20 * 60_000));
    expect(e.isLateNow).toBe(false);
    const l = eligibility(base({ gracePeriodMinutes: 30 }), null, new Date(due.getTime() + 31 * 60_000));
    expect(l.isLateNow).toBe(true);
    expect(l.canSubmit).toBe(true);
  });
  it('blocks late submissions when policy is DISALLOW', () => {
    const e = eligibility(base({ latePolicy: 'DISALLOW' }), null, new Date(due.getTime() + 1000));
    expect(e.canSubmit).toBe(false);
    expect(e.reason).toMatch(/late submissions are not accepted/);
  });
  it('blocks after hard close even when late allowed', () => {
    const e = eligibility(base({ closeAt: new Date(due.getTime() + 2 * H) }), null, new Date(due.getTime() + 3 * H));
    expect(e.canSubmit).toBe(false);
  });
  it('blocks before start date', () => {
    expect(eligibility(base({ startAt: new Date(due.getTime() - H) }), null, new Date(due.getTime() - 2 * H)).canSubmit).toBe(false);
  });
  it('enforces the attempt limit', () => {
    expect(eligibility(base({ maxAttempts: 2 }), { status: 'SUBMITTED', attemptCount: 1 }, new Date(due.getTime() - H)).canSubmit).toBe(true);
    expect(eligibility(base({ maxAttempts: 2 }), { status: 'RESUBMITTED', attemptCount: 2 }, new Date(due.getTime() - H)).canSubmit).toBe(false);
  });
  it('allows one more attempt when returned for revision even at the limit', () => {
    expect(eligibility(base(), { status: 'RETURNED', attemptCount: 1 }, new Date(due.getTime() - H)).canSubmit).toBe(true);
  });
  it('blocks once evaluation has started', () => {
    expect(eligibility(base({ maxAttempts: 3 }), { status: 'UNDER_EVALUATION', attemptCount: 1 }, new Date(due.getTime() - H)).canSubmit).toBe(false);
  });
  it('blocks closed or draft assignments', () => {
    expect(eligibility(base({ status: 'CLOSED' }), null).canSubmit).toBe(false);
    expect(eligibility(base({ status: 'DRAFT' }), null).canSubmit).toBe(false);
  });
});

describe('Late penalty', () => {
  it('deducts a percentage only when late', () => {
    expect(applyLatePenalty(8, 10, true)).toEqual({ final: 7.2, penalty: 0.8 });
    expect(applyLatePenalty(8, 10, false)).toEqual({ final: 8, penalty: 0 });
    expect(applyLatePenalty(0, 50, true)).toEqual({ final: 0, penalty: 0 });
  });
});

describe('Internal assessment calculation engine', () => {
  const items = (vals: (number | null)[], max = 10) => vals.map((v, i) => ({ id: `i${i}`, title: `I${i}`, obtained: v, maximum: max }));
  it('AVERAGE scales the mean fraction by weight and treats missing as zero', () => {
    const r = computeComponent({ id: 'c', key: 'ASG', name: 'A', weight: 10, aggregation: 'AVERAGE', items: items([8, 6, null]) });
    expect(r.fraction).toBeCloseTo((0.8 + 0.6 + 0) / 3);
    expect(r.contribution).toBeCloseTo(4.6667, 3);
  });
  it('BEST_N averages only the best N items', () => {
    const r = computeComponent({ id: 'c', key: 'UT', name: 'UT', weight: 15, aggregation: 'BEST_N', bestN: 2, items: [...items([12, 27], 30), ...items([20], 30).map((x) => ({ ...x, id: 'k' }))] });
    expect(r.usedItemIds.sort()).toEqual(['i1', 'k']);
    expect(r.contribution).toBeCloseTo(((27 / 30 + 20 / 30) / 2) * 15, 6);
  });
  it('SUM divides total obtained by total maximum (different maxima)', () => {
    const r = computeComponent({ id: 'c', key: 'P', name: 'P', weight: 20, aggregation: 'SUM', items: [{ id: 'a', title: 'a', obtained: 5, maximum: 10 }, { id: 'b', title: 'b', obtained: 20, maximum: 30 }] });
    expect(r.fraction).toBeCloseTo(25 / 40);
    expect(r.contribution).toBeCloseTo(12.5);
  });
  it('clamps over-maximum marks and handles components with no items', () => {
    expect(computeComponent({ id: 'c', key: 'X', name: 'X', weight: 5, aggregation: 'AVERAGE', items: items([12]) }).contribution).toBe(5);
    expect(computeComponent({ id: 'c', key: 'X', name: 'X', weight: 5, aggregation: 'AVERAGE', items: [] }).contribution).toBe(0);
  });
  it('rounds the scheme total and evaluates pass status', () => {
    const r = computeScheme(
      [
        { id: '1', key: 'A', name: 'A', weight: 10, aggregation: 'AVERAGE', items: items([7]) },
        { id: '2', key: 'B', name: 'B', weight: 20, aggregation: 'AVERAGE', items: items([3.3]) },
      ],
      { totalMarks: 30, passingPercent: 40, roundTo: 0 },
    );
    expect(r.totalUnrounded).toBeCloseTo(7 + 6.6);
    expect(r.total).toBe(14);
    expect(r.passed).toBe(true);
    expect(r.calcVersion).toBe('eo-ia-1.0');
  });
  it('validates that component weights add up to total marks', () => {
    const bad = assessmentSchemeSchema.safeParse({ name: 'Scheme X', totalMarks: 30, components: [{ key: 'A', name: 'A', category: 'ASSIGNMENT', weight: 10 }] });
    expect(bad.success).toBe(false);
    const dup = assessmentSchemeSchema.safeParse({ name: 'Scheme X', totalMarks: 20, components: [{ key: 'A', name: 'A', category: 'ASSIGNMENT', weight: 10 }, { key: 'A', name: 'B', category: 'QUIZ', weight: 10 }] });
    expect(dup.success).toBe(false);
    const ok = assessmentSchemeSchema.safeParse({ name: 'Scheme X', totalMarks: 20, components: [{ key: 'A', name: 'A', category: 'ASSIGNMENT', weight: 10 }, { key: 'B', name: 'B', category: 'QUIZ', weight: 10, aggregation: 'BEST_N', bestN: 1 }] });
    expect(ok.success).toBe(true);
  });
});

describe('Auto grading', () => {
  const q = (type: string, correct: unknown, extra: object = {}) => ({ id: 'q', type, marks: 2, negativeMarks: 0.5, correct, ...extra });
  it('grades MCQ single and applies negative marking only to wrong answers', () => {
    expect(gradeQuestion(q('MCQ_SINGLE', 'b'), 'b').awarded).toBe(2);
    expect(gradeQuestion(q('MCQ_SINGLE', 'b'), 'a').awarded).toBe(-0.5);
    expect(gradeQuestion(q('MCQ_SINGLE', 'b'), null).awarded).toBe(0);
  });
  it('requires the exact option set for multi-select', () => {
    expect(gradeQuestion(q('MCQ_MULTI', ['a', 'c']), ['c', 'a']).correct).toBe(true);
    expect(gradeQuestion(q('MCQ_MULTI', ['a', 'c']), ['a']).correct).toBe(false);
  });
  it('normalises fill-in-the-blank answers', () => {
    expect(gradeQuestion(q('FILL_BLANK', ['Super Key', 'superkey']), '  super   key ').correct).toBe(true);
  });
  it('supports numeric tolerance', () => {
    expect(gradeQuestion(q('NUMERIC', { value: 3.14, tolerance: 0.01 }), '3.145').correct).toBe(true);
    expect(gradeQuestion(q('NUMERIC', { value: 3.14, tolerance: 0.01 }), 3.2).correct).toBe(false);
  });
  it('grades match-the-pairs by left index', () => {
    const pairs = [{ left: 'A', right: '1' }, { left: 'B', right: '2' }];
    expect(gradeQuestion(q('MATCH', null, { pairs }), { 0: '1', 1: '2' }).correct).toBe(true);
    expect(gradeQuestion(q('MATCH', null, { pairs }), { 0: '2', 1: '1' }).correct).toBe(false);
  });
  it('leaves subjective questions for manual evaluation and never totals below zero', () => {
    const r = gradeAll([q('LONG_ANSWER', null), { ...q('TRUE_FALSE', true), id: 't' }], { t: false });
    expect(r.needsManual).toBe(true);
    expect(r.autoTotal).toBe(0);
  });
  it('validates answer keys when authoring', () => {
    expect(validateQuestionAnswerKey({ type: 'MCQ_SINGLE', options: [{ id: 'a' }, { id: 'b' }], correct: 'z' })).toMatch(/correct option/);
    expect(validateQuestionAnswerKey({ type: 'TRUE_FALSE', correct: true })).toBeNull();
  });
});

describe('Assignment validation', () => {
  const valid = { title: 'Lab', maxMarks: 10, dueAt: '2026-11-01T10:00:00Z', questions: [], rubric: [] };
  it('rejects question marks exceeding maximum marks', () => {
    const r = assignmentSchema.safeParse({ ...valid, maxMarks: 1, questions: [{ type: 'TRUE_FALSE', prompt: 'x', correct: true, marks: 2 }] });
    expect(r.success).toBe(false);
  });
  it('requires rubric criteria to add up to maximum marks', () => {
    expect(assignmentSchema.safeParse({ ...valid, rubric: [{ title: 'a', maxMarks: 4 }] }).success).toBe(false);
    expect(assignmentSchema.safeParse({ ...valid, rubric: [{ title: 'a', maxMarks: 4 }, { title: 'b', maxMarks: 6 }] }).success).toBe(true);
  });
  it('rejects due date before start date', () => {
    expect(assignmentSchema.safeParse({ ...valid, startAt: '2026-11-02T10:00:00Z' }).success).toBe(false);
  });
});

describe('Misc rules', () => {
  it('routes roles to the right portal', () => {
    expect(landingPathFor(['STUDENT'])).toBe('/student/dashboard');
    expect(landingPathFor(['FACULTY', 'STUDENT'])).toBe('/faculty/dashboard');
    expect(landingPathFor(['HOD', 'FACULTY'])).toBe('/admin/dashboard');
    expect(landingPathFor(['EVALUATOR'])).toBe('/evaluator/dashboard');
  });
  it('enforces the password policy', () => {
    expect(passwordSchema.safeParse('short1').success).toBe(false);
    expect(passwordSchema.safeParse('onlyletters').success).toBe(false);
    expect(passwordSchema.safeParse('Valid pass 9').success).toBe(true);
  });
  it('parses CSV with quotes and neutralises formula injection on export', () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"']]);
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
  });
});

describe('Upload validation', () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  it('accepts a real PDF with a .pdf extension', async () => {
    expect(await validateFileContent(pdf, 'report.pdf', ['pdf'])).toMatchObject({ ok: true, mime: 'application/pdf' });
  });
  it('rejects disallowed extensions and spoofed content', async () => {
    expect((await validateFileContent(pdf, 'x.exe', ['pdf'])).ok).toBe(false);
    expect((await validateFileContent(Buffer.from('not a pdf'), 'x.pdf', ['pdf'])).ok).toBe(false);
    expect((await validateFileContent(pdf, 'code.py', ['py'])).ok).toBe(false);
  });
  it('accepts plain-text source files', async () => {
    expect((await validateFileContent(Buffer.from('print("hi")\n'), 'a.py', ['py'])).ok).toBe(true);
  });
  it('sanitises file names', () => {
    expect(safeDisplayName('../../etc/pa<ss>wd.txt')).toBe('passwd.txt');
    expect(extensionOf('Report.Final.PDF')).toBe('pdf');
  });
});
