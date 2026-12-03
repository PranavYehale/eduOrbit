/**
 * Pure internal-assessment calculation engine.
 *
 * A scheme has components (e.g. Assignments 10, Unit Test 15, Practical 25 = 50).
 * Each component aggregates the student's items (assignments/quizzes/manual marks)
 * in that component, normalised to a fraction 0..1, then scales by the component weight.
 *
 *   item fraction        = obtained / maximum
 *   component fraction   = AVERAGE | BEST_N average | SUM(obtained)/SUM(maximum)
 *   weighted contribution = component fraction × component weight
 *
 * Missing items (not submitted / not evaluated) count as 0 for AVERAGE and SUM,
 * and are simply the lowest for BEST_N. Unpublished marks are never included.
 */
export interface CalcItem {
  id: string;
  title: string;
  obtained: number | null; // null = no published mark (counts as 0)
  maximum: number;
}
export interface CalcComponent {
  id: string;
  key: string;
  name: string;
  weight: number;
  aggregation: 'AVERAGE' | 'BEST_N' | 'SUM';
  bestN?: number | null;
  items: CalcItem[];
}
export interface ComponentResult {
  componentId: string;
  key: string;
  name: string;
  weight: number;
  aggregation: string;
  itemCount: number;
  usedItemIds: string[];
  fraction: number; // 0..1
  contribution: number; // fraction × weight (unrounded)
  explanation: string;
}
export interface SchemeResult {
  components: ComponentResult[];
  total: number; // rounded
  totalUnrounded: number;
  totalMarks: number;
  percent: number;
  passed: boolean | null;
  calcVersion: string;
}

export const CALC_VERSION = 'eo-ia-1.0';

function round(n: number, dp: number) {
  const f = 10 ** dp;
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function computeComponent(c: CalcComponent): ComponentResult {
  const items = c.items.filter((i) => i.maximum > 0);
  let fraction = 0;
  let used: CalcItem[] = items;
  let explanation = '';
  if (items.length === 0) {
    explanation = 'No assessed items yet';
  } else if (c.aggregation === 'SUM') {
    const ob = items.reduce((s, i) => s + (i.obtained ?? 0), 0);
    const mx = items.reduce((s, i) => s + i.maximum, 0);
    fraction = ob / mx;
    explanation = `Σ obtained ${round(ob, 2)} / Σ maximum ${round(mx, 2)}`;
  } else {
    const fracs = items.map((i) => ({ i, f: Math.min(1, (i.obtained ?? 0) / i.maximum) }));
    if (c.aggregation === 'BEST_N') {
      const n = Math.max(1, Math.min(c.bestN ?? fracs.length, fracs.length));
      fracs.sort((a, b) => b.f - a.f);
      const best = fracs.slice(0, n);
      used = best.map((b) => b.i);
      fraction = best.reduce((s, b) => s + b.f, 0) / n;
      explanation = `Average of best ${n} of ${fracs.length} item(s)`;
    } else {
      fraction = fracs.reduce((s, b) => s + b.f, 0) / fracs.length;
      explanation = `Average of ${fracs.length} item(s)`;
    }
  }
  fraction = Math.max(0, Math.min(1, fraction));
  return {
    componentId: c.id,
    key: c.key,
    name: c.name,
    weight: c.weight,
    aggregation: c.aggregation,
    itemCount: items.length,
    usedItemIds: used.map((u) => u.id),
    fraction,
    contribution: fraction * c.weight,
    explanation: `${explanation} → ${round(fraction * 100, 2)}% × ${c.weight} = ${round(fraction * c.weight, 2)}`,
  };
}

export function computeScheme(
  components: CalcComponent[],
  opts: { totalMarks: number; passingPercent?: number | null; roundTo?: number },
): SchemeResult {
  const results = components.map(computeComponent);
  const totalUnrounded = results.reduce((s, r) => s + r.contribution, 0);
  const total = round(totalUnrounded, opts.roundTo ?? 0);
  const percent = opts.totalMarks > 0 ? round((total / opts.totalMarks) * 100, 2) : 0;
  return {
    components: results,
    total,
    totalUnrounded,
    totalMarks: opts.totalMarks,
    percent,
    passed: opts.passingPercent == null ? null : percent >= opts.passingPercent,
    calcVersion: CALC_VERSION,
  };
}

/** Late penalty: percent of awarded marks deducted, never below zero. */
export function applyLatePenalty(awarded: number, penaltyPercent: number, isLate: boolean): { final: number; penalty: number } {
  if (!isLate || penaltyPercent <= 0) return { final: round(awarded, 2), penalty: 0 };
  const penalty = round((awarded * penaltyPercent) / 100, 2);
  return { final: Math.max(0, round(awarded - penalty, 2)), penalty };
}
