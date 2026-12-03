'use client';
import { QUESTION_TYPE_LABELS, type QuestionType } from '@eduorbit/shared';
import { Input, Select, Textarea } from '@/components/ui/form';
import { cn } from '@/lib/cn';
import type { Question } from '@/lib/types';

/** Accessible answer control for every question type. Value shapes match the server's grader. */
export function QuestionInput({ q, value, onChange, disabled, number }: { q: Question; value: unknown; onChange: (v: unknown) => void; disabled?: boolean; number: number }) {
  const name = `q-${q.id}`;
  const legend = (
    <legend className="mb-2 w-full">
      <span className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">Question {number}</span>
        <span className="text-xs text-muted">
          {QUESTION_TYPE_LABELS[q.type as QuestionType] ?? q.type} · {q.marks} mark{q.marks === 1 ? '' : 's'}
          {q.negativeMarks > 0 && ` · −${q.negativeMarks} if wrong`}
        </span>
      </span>
      <span className="prose-plain mt-1 block text-sm">{q.prompt}</span>
    </legend>
  );
  const opt = 'flex cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-sm hover:border-brand-200 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50';
  let control: React.ReactNode;
  switch (q.type) {
    case 'MCQ_SINGLE':
      control = (q.options ?? []).map((o) => (
        <label key={o.id} className={opt}>
          <input type="radio" name={name} className="h-4 w-4 accent-brand-600" checked={value === o.id} disabled={disabled} onChange={() => onChange(o.id)} />
          {o.text}
        </label>
      ));
      break;
    case 'MCQ_MULTI': {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      control = (q.options ?? []).map((o) => (
        <label key={o.id} className={opt}>
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={arr.includes(o.id)} disabled={disabled} onChange={(e) => onChange(e.target.checked ? [...arr, o.id] : arr.filter((x) => x !== o.id))} />
          {o.text}
        </label>
      ));
      break;
    }
    case 'TRUE_FALSE':
      control = (
        <div className="grid grid-cols-2 gap-2">
          {[true, false].map((b) => (
            <label key={String(b)} className={opt}>
              <input type="radio" name={name} className="h-4 w-4 accent-brand-600" checked={value === b} disabled={disabled} onChange={() => onChange(b)} />
              {b ? 'True' : 'False'}
            </label>
          ))}
        </div>
      );
      break;
    case 'NUMERIC':
      control = <Input aria-label={`Answer to question ${number}`} type="number" step="any" className="max-w-xs" value={(value as string | number | undefined) ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />;
      break;
    case 'FILL_BLANK':
    case 'SINGLE_WORD':
      control = <Input aria-label={`Answer to question ${number}`} className="max-w-md" value={(value as string) ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
      break;
    case 'MATCH': {
      const map = (value && typeof value === 'object' ? value : {}) as Record<string, string>;
      control = (
        <div className="space-y-2">
          {(q.matchLeft ?? []).map((left, i) => (
            <div key={i} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr]">
              <span className="text-sm" id={`${name}-l${i}`}>{left}</span>
              <Select aria-labelledby={`${name}-l${i}`} value={map[String(i)] ?? ''} disabled={disabled} onChange={(e) => onChange({ ...map, [String(i)]: e.target.value })}>
                <option value="">Choose a match…</option>
                {(q.matchRight ?? []).map((r) => <option key={r} value={r}>{r}</option>)}
              </Select>
            </div>
          ))}
        </div>
      );
      break;
    }
    default:
      control = <Textarea aria-label={`Answer to question ${number}`} rows={q.type === 'LONG_ANSWER' ? 8 : 3} value={(value as string) ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <fieldset className={cn('rounded-xl border border-line bg-white p-4')}>
      {legend}
      <div className="space-y-2">{control}</div>
    </fieldset>
  );
}

/** Read-only rendering of a submitted answer (for evaluators and history). */
export function AnswerView({ q, value }: { q: Question; value: unknown }) {
  if (value === undefined || value === null || value === '') return <span className="text-sm italic text-muted">Not answered</span>;
  const optText = (id: unknown) => q.options?.find((o) => o.id === id)?.text ?? String(id);
  switch (q.type) {
    case 'MCQ_SINGLE':
      return <span className="text-sm">{optText(value)}</span>;
    case 'MCQ_MULTI':
      return <span className="text-sm">{(value as string[]).map(optText).join(', ')}</span>;
    case 'TRUE_FALSE':
      return <span className="text-sm">{value ? 'True' : 'False'}</span>;
    case 'MATCH':
      return (
        <ul className="text-sm">
          {(q.pairs ?? q.matchLeft?.map((l) => ({ left: l, right: '' })) ?? []).map((p, i) => (
            <li key={i}>{p.left} → {(value as Record<string, string>)[String(i)] ?? '—'}</li>
          ))}
        </ul>
      );
    default:
      return <span className="prose-plain text-sm">{String(value)}</span>;
  }
}

export function correctAnswerText(q: Question): string {
  const c = q.correct;
  const optText = (id: unknown) => q.options?.find((o) => o.id === id)?.text ?? String(id);
  switch (q.type) {
    case 'MCQ_SINGLE': return optText(c);
    case 'MCQ_MULTI': return (c as string[] | undefined)?.map(optText).join(', ') ?? '';
    case 'TRUE_FALSE': return c ? 'True' : 'False';
    case 'FILL_BLANK': case 'SINGLE_WORD': return (c as string[] | undefined)?.join(' / ') ?? '';
    case 'NUMERIC': { const n = c as { value: number; tolerance?: number } | undefined; return n ? `${n.value}${n.tolerance ? ` ± ${n.tolerance}` : ''}` : ''; }
    case 'MATCH': return (q.pairs ?? []).map((p) => `${p.left} → ${p.right}`).join('; ');
    default: return 'Evaluated manually';
  }
}
