/** Server-side auto grading of objective questions. Pure and deterministic. */
export interface GradableQuestion {
  id: string;
  type: string;
  marks: number;
  negativeMarks: number;
  correct: unknown;
  pairs?: { left: string; right: string }[] | null;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Returns awarded marks or null when the question needs manual evaluation. */
export function gradeQuestion(q: GradableQuestion, answer: unknown): { awarded: number | null; correct: boolean | null } {
  const unanswered =
    answer === undefined || answer === null || answer === '' || (Array.isArray(answer) && answer.length === 0);
  const result = (ok: boolean) => ({
    awarded: ok ? q.marks : unanswered ? 0 : -Math.abs(q.negativeMarks || 0),
    correct: ok,
  });
  switch (q.type) {
    case 'MCQ_SINGLE':
      return result(typeof answer === 'string' && answer === q.correct);
    case 'MCQ_MULTI': {
      const a = Array.isArray(answer) ? [...new Set(answer.map(String))].sort() : [];
      const c = Array.isArray(q.correct) ? [...new Set((q.correct as unknown[]).map(String))].sort() : [];
      return result(a.length === c.length && a.every((v, i) => v === c[i]));
    }
    case 'TRUE_FALSE':
      return result(typeof answer === 'boolean' && answer === q.correct);
    case 'FILL_BLANK':
    case 'SINGLE_WORD': {
      const accepted = Array.isArray(q.correct) ? (q.correct as unknown[]).map(norm) : [];
      return result(!unanswered && accepted.includes(norm(answer)));
    }
    case 'NUMERIC': {
      const c = q.correct as { value: number; tolerance?: number };
      const n = typeof answer === 'number' ? answer : Number(answer);
      return result(!unanswered && Number.isFinite(n) && Math.abs(n - c.value) <= (c.tolerance ?? 0) + 1e-9);
    }
    case 'MATCH': {
      // answer: Record<leftIndex, rightText>
      const pairs = q.pairs ?? [];
      if (!answer || typeof answer !== 'object') return result(false);
      const a = answer as Record<string, unknown>;
      const ok = pairs.every((p, i) => norm(a[String(i)]) === norm(p.right));
      return result(ok);
    }
    default:
      return { awarded: null, correct: null };
  }
}

export function gradeAll(questions: GradableQuestion[], answers: Record<string, unknown> | null | undefined) {
  let auto = 0;
  let needsManual = false;
  const perQuestion: Record<string, { awarded: number | null; correct: boolean | null }> = {};
  for (const q of questions) {
    const r = gradeQuestion(q, answers?.[q.id]);
    perQuestion[q.id] = r;
    if (r.awarded === null) needsManual = true;
    else auto += r.awarded;
  }
  return { autoTotal: Math.max(0, Math.round(auto * 100) / 100), needsManual, perQuestion };
}
