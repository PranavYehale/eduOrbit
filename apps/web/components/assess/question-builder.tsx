'use client';
import { QUESTION_TYPE_LABELS, QUESTION_TYPES, type QuestionType } from '@eduorbit/shared';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';

export interface QDraft {
  key: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; text: string }[];
  pairs: { left: string; right: string }[];
  correct: unknown;
  marks: number;
  negativeMarks: number;
}
const letters = 'abcdefghij';
export const newQuestion = (type: QuestionType = 'MCQ_SINGLE'): QDraft => ({
  key: Math.random().toString(36).slice(2),
  type,
  prompt: '',
  options: type.startsWith('MCQ') ? [{ id: 'a', text: '' }, { id: 'b', text: '' }] : [],
  pairs: type === 'MATCH' ? [{ left: '', right: '' }, { left: '', right: '' }] : [],
  correct: type === 'MCQ_MULTI' ? [] : type === 'TRUE_FALSE' ? true : type === 'FILL_BLANK' || type === 'SINGLE_WORD' ? [''] : type === 'NUMERIC' ? { value: 0, tolerance: 0 } : null,
  marks: 1,
  negativeMarks: 0,
});
export const fromServer = (q: { type: string; prompt: string; options?: { id: string; text: string }[] | null; pairs?: { left: string; right: string }[] | null; correct?: unknown; marks: number; negativeMarks: number }): QDraft => ({
  key: Math.random().toString(36).slice(2),
  type: q.type as QuestionType,
  prompt: q.prompt,
  options: q.options ?? [],
  pairs: q.pairs ?? [],
  correct: q.correct ?? null,
  marks: Number(q.marks),
  negativeMarks: Number(q.negativeMarks),
});
export const toPayload = (q: QDraft) => ({
  type: q.type,
  prompt: q.prompt,
  options: q.type.startsWith('MCQ') ? q.options : null,
  pairs: q.type === 'MATCH' ? q.pairs : null,
  correct: ['FILL_BLANK', 'SINGLE_WORD'].includes(q.type) ? (q.correct as string[]).map((s) => s.trim()).filter(Boolean) : ['SHORT_ANSWER', 'LONG_ANSWER', 'MATCH'].includes(q.type) ? null : q.correct,
  marks: q.marks,
  negativeMarks: q.negativeMarks,
});

export function QuestionBuilder({ items, onChange, errors, allowedTypes = [...QUESTION_TYPES] }: { items: QDraft[]; onChange: (v: QDraft[]) => void; errors?: Record<string, string>; allowedTypes?: QuestionType[] }) {
  const upd = (i: number, patch: Partial<QDraft>) => onChange(items.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, d: number) => {
    const n = [...items];
    const [x] = n.splice(i, 1);
    n.splice(i + d, 0, x);
    onChange(n);
  };
  const total = items.reduce((s, q) => s + (Number(q.marks) || 0), 0);
  return (
    <div className="space-y-3">
      {items.map((q, i) => {
        const err = (k: string) => errors?.[`questions.${i}.${k}`];
        return (
          <fieldset key={q.key} className="rounded-xl border border-line bg-canvas/50 p-4">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="font-semibold">Q{i + 1}</span>
              <Select aria-label="Question type" className="h-9 w-auto" value={q.type} onChange={(e) => upd(i, { ...newQuestion(e.target.value as QuestionType), key: q.key, prompt: q.prompt, marks: q.marks })}>
                {allowedTypes.map((t) => <option key={t} value={t}>{QUESTION_TYPE_LABELS[t]}</option>)}
              </Select>
              <span className="ml-auto flex gap-1">
                <Button size="icon" variant="ghost" aria-label="Move question up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label="Move question down" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label="Delete question" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-bad-600" /></Button>
              </span>
            </div>
            <div className="space-y-3">
              <Field label="Question" htmlFor={`qp-${q.key}`} error={err('prompt')}>
                <Textarea id={`qp-${q.key}`} rows={2} value={q.prompt} onChange={(e) => upd(i, { prompt: e.target.value })} />
              </Field>
              {q.type.startsWith('MCQ') && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Options <span className="font-normal text-muted">— tick the correct {q.type === 'MCQ_MULTI' ? 'ones' : 'one'}</span></p>
                  {q.options.map((o, k) => (
                    <div key={o.id} className="flex items-center gap-2">
                      <input
                        type={q.type === 'MCQ_MULTI' ? 'checkbox' : 'radio'}
                        name={`qc-${q.key}`}
                        aria-label={`Option ${o.id} is correct`}
                        className="h-4 w-4 accent-brand-600"
                        checked={q.type === 'MCQ_MULTI' ? (q.correct as string[]).includes(o.id) : q.correct === o.id}
                        onChange={(e) => upd(i, { correct: q.type === 'MCQ_MULTI' ? (e.target.checked ? [...(q.correct as string[]), o.id] : (q.correct as string[]).filter((x) => x !== o.id)) : o.id })}
                      />
                      <Input aria-label={`Option ${o.id}`} value={o.text} onChange={(e) => upd(i, { options: q.options.map((x, z) => (z === k ? { ...x, text: e.target.value } : x)) })} />
                      <Button size="icon" variant="ghost" aria-label={`Remove option ${o.id}`} disabled={q.options.length <= 2} onClick={() => upd(i, { options: q.options.filter((_, z) => z !== k), correct: Array.isArray(q.correct) ? (q.correct as string[]).filter((x) => x !== o.id) : q.correct === o.id ? null : q.correct })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  {q.options.length < 10 && <Button size="sm" variant="ghost" onClick={() => upd(i, { options: [...q.options, { id: letters.split('').find((l) => !q.options.some((o) => o.id === l))!, text: '' }] })}><Plus className="h-3.5 w-3.5" aria-hidden />Add option</Button>}
                </div>
              )}
              {q.type === 'TRUE_FALSE' && (
                <div className="flex gap-4 text-sm">
                  {[true, false].map((b) => <label key={String(b)} className="flex items-center gap-2"><input type="radio" name={`tf-${q.key}`} className="accent-brand-600" checked={q.correct === b} onChange={() => upd(i, { correct: b })} />{b ? 'True' : 'False'} is correct</label>)}
                </div>
              )}
              {(q.type === 'FILL_BLANK' || q.type === 'SINGLE_WORD') && (
                <Field label="Accepted answers" htmlFor={`qa-${q.key}`} hint="One per line. Matching ignores case and extra spaces." error={err('correct')}>
                  <Textarea id={`qa-${q.key}`} rows={2} value={(q.correct as string[]).join('\n')} onChange={(e) => upd(i, { correct: e.target.value.split('\n') })} />
                </Field>
              )}
              {q.type === 'NUMERIC' && (
                <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                  <Field label="Correct value" htmlFor={`qn-${q.key}`}><Input id={`qn-${q.key}`} type="number" step="any" value={(q.correct as { value: number }).value} onChange={(e) => upd(i, { correct: { ...(q.correct as object), value: Number(e.target.value) } })} /></Field>
                  <Field label="Tolerance (±)" htmlFor={`qt-${q.key}`}><Input id={`qt-${q.key}`} type="number" step="any" min={0} value={(q.correct as { tolerance?: number }).tolerance ?? 0} onChange={(e) => upd(i, { correct: { ...(q.correct as object), tolerance: Number(e.target.value) } })} /></Field>
                </div>
              )}
              {q.type === 'MATCH' && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Pairs <span className="font-normal text-muted">— students see the right column shuffled</span></p>
                  {q.pairs.map((p, k) => (
                    <div key={k} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                      <Input aria-label={`Left ${k + 1}`} placeholder="Left" value={p.left} onChange={(e) => upd(i, { pairs: q.pairs.map((x, z) => (z === k ? { ...x, left: e.target.value } : x)) })} />
                      <Input aria-label={`Right ${k + 1}`} placeholder="Matches" value={p.right} onChange={(e) => upd(i, { pairs: q.pairs.map((x, z) => (z === k ? { ...x, right: e.target.value } : x)) })} />
                      <Button size="icon" variant="ghost" aria-label={`Remove pair ${k + 1}`} disabled={q.pairs.length <= 2} onClick={() => upd(i, { pairs: q.pairs.filter((_, z) => z !== k) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button size="sm" variant="ghost" onClick={() => upd(i, { pairs: [...q.pairs, { left: '', right: '' }] })}><Plus className="h-3.5 w-3.5" aria-hidden />Add pair</Button>
                </div>
              )}
              {err('correct') && !['FILL_BLANK', 'SINGLE_WORD'].includes(q.type) && <p role="alert" className="text-xs font-medium text-bad-600">{err('correct')}</p>}
              <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                <Field label="Marks" htmlFor={`qm-${q.key}`} error={err('marks')}><Input id={`qm-${q.key}`} type="number" min={0} step="0.5" value={q.marks} onChange={(e) => upd(i, { marks: Number(e.target.value) })} /></Field>
                {!['SHORT_ANSWER', 'LONG_ANSWER'].includes(q.type) && <Field label="Negative marks" htmlFor={`qneg-${q.key}`}><Input id={`qneg-${q.key}`} type="number" min={0} step="0.25" value={q.negativeMarks} onChange={(e) => upd(i, { negativeMarks: Number(e.target.value) })} /></Field>}
              </div>
            </div>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => onChange([...items, newQuestion()])}><Plus className="h-4 w-4" aria-hidden />Add question</Button>
        {items.length > 0 && <span className="text-sm text-muted">Question marks total: <span className="font-semibold tabular-nums text-ink">{total}</span></span>}
      </div>
      {errors?.questions && <p role="alert" className="text-sm font-medium text-bad-600">{errors.questions}</p>}
    </div>
  );
}

export { Checkbox };
