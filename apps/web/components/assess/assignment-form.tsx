'use client';
import { ASSIGNMENT_KIND_LABELS, ASSIGNMENT_KINDS, assignmentSchema, type AssignmentKind } from '@eduorbit/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Notice } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { ApiError, get, patch, post } from '@/lib/api';
import { fromLocalInput, toLocalInput } from '@/lib/format';
import type { Assignment, OfferingDetail, Scheme } from '@/lib/types';
import { fromServer, newQuestion, QuestionBuilder, toPayload, type QDraft } from './question-builder';
import { CodeEditor } from '@/components/code/code-editor';
import { getLanguage, SUPPORTED_LANGUAGES } from '@/components/code/languages';

interface Draft {
  title: string; instructions: string; kind: AssignmentKind; unitId: string; maxMarks: number;
  startAt: string | null; dueAt: string | null; gracePeriodMinutes: number; latePolicy: string; latePenaltyPercent: number; closeAt: string | null;
  maxAttempts: number; allowFileUpload: boolean; allowTextAnswer: boolean; allowedExtensions: string; maxFileSizeMb: number; maxFiles: number;
  isRequired: boolean; requiresModeration: boolean; defaultEvaluatorId: string; assessmentComponentId: string;
  programmingLanguage: string; starterCode: string; testCases: { input: string; expected: string; description?: string }[];
  questions: QDraft[]; rubric: { key: string; title: string; description: string; maxMarks: number }[];
}
const inAWeek = () => { const d = new Date(Date.now() + 7 * 86400000); d.setUTCHours(17, 30, 0, 0); return d.toISOString(); };

function initial(a?: Assignment): Draft {
  if (!a) return { title: '', instructions: '', kind: 'SUBJECTIVE', unitId: '', maxMarks: 10, startAt: null, dueAt: inAWeek(), gracePeriodMinutes: 0, latePolicy: 'ALLOW_WITH_PENALTY', latePenaltyPercent: 10, closeAt: null, maxAttempts: 1, allowFileUpload: true, allowTextAnswer: true, allowedExtensions: 'pdf, docx, zip', maxFileSizeMb: 10, maxFiles: 3, isRequired: true, requiresModeration: false, defaultEvaluatorId: '', assessmentComponentId: '', programmingLanguage: 'python', starterCode: '', testCases: [], questions: [], rubric: [] };
  return {
    title: a.title, instructions: a.instructions ?? '', kind: a.kind as AssignmentKind, unitId: a.unitId ?? '', maxMarks: Number(a.maxMarks), startAt: a.startAt, dueAt: a.dueAt, gracePeriodMinutes: a.gracePeriodMinutes,
    latePolicy: a.latePolicy, latePenaltyPercent: Number(a.latePenaltyPercent), closeAt: a.closeAt, maxAttempts: a.maxAttempts, allowFileUpload: a.allowFileUpload, allowTextAnswer: a.allowTextAnswer,
    allowedExtensions: a.allowedExtensions.join(', '), maxFileSizeMb: a.maxFileSizeMb, maxFiles: a.maxFiles, isRequired: a.isRequired, requiresModeration: a.requiresModeration,
    defaultEvaluatorId: a.defaultEvaluatorId ?? '', assessmentComponentId: a.assessmentComponentId ?? '',
    programmingLanguage: a.programmingConfig?.language ?? 'python',
    starterCode: a.programmingConfig?.starterCode ?? '',
    testCases: a.programmingConfig?.testCases?.map((tc) => ({ input: tc.input ?? '', expected: tc.expected ?? '', description: tc.description })) ?? [],
    questions: a.questions.map(fromServer),
    rubric: a.rubric.map((r) => ({ key: r.id, title: r.title, description: r.description ?? '', maxMarks: Number(r.maxMarks) })),
  };
}

export function AssignmentForm({ offeringId, existing }: { offeringId: string; existing?: Assignment }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(() => initial(existing));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const offering = useQuery({ queryKey: ['offering', offeringId], queryFn: () => get<OfferingDetail>(`/offerings/${offeringId}`) });
  const content = useQuery({ queryKey: ['content', offeringId], queryFn: () => get<{ units: { id: string; title: string }[] }>(`/offerings/${offeringId}/content`) });
  const schemes = useQuery({ queryKey: ['schemes', 'all'], queryFn: () => get<Scheme[]>('/assessment-schemes', { all: true }) });
  const scheme = schemes.data?.find((s) => s.id === offering.data?.assessmentSchemeId);
  const submitted = existing && existing.status !== 'DRAFT';

  const payload = () => ({
    title: d.title, instructions: d.instructions || null, kind: d.kind, unitId: d.unitId || null, maxMarks: d.maxMarks, startAt: d.startAt, dueAt: d.dueAt, gracePeriodMinutes: d.gracePeriodMinutes,
    latePolicy: d.latePolicy, latePenaltyPercent: d.latePolicy === 'ALLOW_WITH_PENALTY' ? d.latePenaltyPercent : 0, closeAt: d.closeAt, maxAttempts: d.maxAttempts,
    allowFileUpload: d.allowFileUpload, allowTextAnswer: d.allowTextAnswer, allowedExtensions: d.allowedExtensions.split(/[\s,]+/).map((x) => x.replace(/^\./, '').toLowerCase()).filter(Boolean),
    maxFileSizeMb: d.maxFileSizeMb, maxFiles: d.maxFiles, isRequired: d.isRequired, requiresModeration: d.requiresModeration, defaultEvaluatorId: d.defaultEvaluatorId || null,
    assessmentComponentId: d.assessmentComponentId || null,
    programmingConfig: d.kind === 'PROGRAMMING' ? {
      language: d.programmingLanguage,
      starterCode: d.starterCode || '',
      testCases: d.testCases.filter((tc) => tc.input || tc.expected),
    } : null,
    questions: d.questions.map(toPayload), rubric: d.rubric.map((r) => ({ title: r.title, description: r.description || null, maxMarks: r.maxMarks })),
  });

  const save = async () => {
    const body = payload();
    const check = assignmentSchema.safeParse(body);
    if (!check.success) {
      const fe: Record<string, string> = {};
      for (const i of check.error.issues) fe[i.path.join('.')] ??= i.message;
      setErrors(fe);
      toast.error('Please correct the highlighted fields');
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const r = existing ? await patch<{ id: string }>(`/assignments/${existing.id}`, body) : await post<{ id: string }>(`/offerings/${offeringId}/assignments`, body);
      toast.success(existing ? 'Assignment saved' : 'Assignment created as a draft');
      await qc.invalidateQueries({ queryKey: ['assignment', r.id] });
      router.push(`/assignments/${r.id}`);
    } catch (e) {
      setErrors((e as ApiError).fieldErrors ?? {});
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const rubricTotal = d.rubric.reduce((s, r) => s + (Number(r.maxMarks) || 0), 0);
  const staff = offering.data?.staff ?? [];

  return (
    <div className="space-y-6">
      {submitted && <Notice tone="info">Once students have submitted, maximum marks, questions and the rubric are locked so earlier submissions stay comparable. Dates, instructions and policies can still change.</Notice>}
      <Card>
        <CardHeader title="Basics" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor="a-title" required error={errors.title} className="sm:col-span-2"><Input id="a-title" value={d.title} onChange={(e) => set('title', e.target.value)} invalid={!!errors.title} /></Field>
          <Field label="Type" htmlFor="a-kind"><Select id="a-kind" value={d.kind} onChange={(e) => set('kind', e.target.value as AssignmentKind)}>{ASSIGNMENT_KINDS.map((k) => <option key={k} value={k}>{ASSIGNMENT_KIND_LABELS[k]}</option>)}</Select></Field>
          <Field label="Unit" htmlFor="a-unit"><Select id="a-unit" value={d.unitId} onChange={(e) => set('unitId', e.target.value)}><option value="">General</option>{content.data?.units.map((u) => <option key={u.id} value={u.id}>{u.title}</option>)}</Select></Field>
          <Field label="Instructions" htmlFor="a-ins" className="sm:col-span-2"><Textarea id="a-ins" rows={6} value={d.instructions} onChange={(e) => set('instructions', e.target.value)} /></Field>
          <Field label="Maximum marks" htmlFor="a-max" required error={errors.maxMarks}><Input id="a-max" type="number" min={0.5} step="0.5" value={d.maxMarks} onChange={(e) => set('maxMarks', Number(e.target.value))} /></Field>
          <div className="flex items-end"><Checkbox label="Required for course completion" checked={d.isRequired} onChange={(e) => set('isRequired', e.target.checked)} /></div>
        </CardBody>
      </Card>
      {d.kind === 'PROGRAMMING' && (
        <Card>
          <CardHeader
            title="Programming & Code Settings"
            description="Configure language, starter boilerplate template, and test cases for students."
          />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Target Programming Language" htmlFor="p-lang">
                <Select
                  id="p-lang"
                  value={d.programmingLanguage}
                  onChange={(e) => {
                    const lang = e.target.value;
                    set('programmingLanguage', lang);
                    if (!d.starterCode) {
                      set('starterCode', getLanguage(lang).boilerplate);
                    }
                  }}
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1.5">
                Starter / Boilerplate Code (Optional)
              </label>
              <p className="text-xs text-muted mb-2">
                This code template will be pre-loaded in the student's in-browser code editor.
              </p>
              <CodeEditor
                value={d.starterCode}
                onChange={(v) => set('starterCode', v)}
                placeholder={`// Enter starter code for ${d.programmingLanguage}...`}
                minHeight="180px"
                maxHeight="320px"
              />
            </div>

            <div className="space-y-3 pt-3 border-t border-line">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-ink">Sample Test Cases (Optional)</h4>
                  <p className="text-xs text-muted">
                    Students can test their solution against these inputs and expected outputs before submitting.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    set('testCases', [
                      ...d.testCases,
                      { input: '', expected: '', description: `Test Case ${d.testCases.length + 1}` },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  Add Test Case
                </Button>
              </div>

              {d.testCases.map((tc, idx) => (
                <div key={idx} className="rounded-xl border border-line bg-canvas p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink">
                      Test Case #{idx + 1} {tc.description ? `· ${tc.description}` : ''}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove test case ${idx + 1}`}
                      onClick={() => set('testCases', d.testCases.filter((_, j) => j !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-bad-600" />
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Sample Input (stdin)" htmlFor={`tc-in-${idx}`}>
                      <Textarea
                        id={`tc-in-${idx}`}
                        rows={2}
                        value={tc.input}
                        onChange={(e) =>
                          set(
                            'testCases',
                            d.testCases.map((x, j) => (j === idx ? { ...x, input: e.target.value } : x))
                          )
                        }
                        placeholder="e.g. 5 10"
                        className="font-mono text-xs"
                      />
                    </Field>
                    <Field label="Expected Output (stdout)" htmlFor={`tc-out-${idx}`}>
                      <Textarea
                        id={`tc-out-${idx}`}
                        rows={2}
                        value={tc.expected}
                        onChange={(e) =>
                          set(
                            'testCases',
                            d.testCases.map((x, j) => (j === idx ? { ...x, expected: e.target.value } : x))
                          )
                        }
                        placeholder="e.g. 15"
                        className="font-mono text-xs"
                      />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title="Schedule & late work" description="All times are India Standard Time." />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Opens" htmlFor="a-start" hint="Optional" error={errors.startAt}><Input id="a-start" type="datetime-local" value={toLocalInput(d.startAt)} onChange={(e) => set('startAt', fromLocalInput(e.target.value))} /></Field>
          <Field label="Due" htmlFor="a-due" required error={errors.dueAt}><Input id="a-due" type="datetime-local" value={toLocalInput(d.dueAt)} onChange={(e) => set('dueAt', fromLocalInput(e.target.value))} invalid={!!errors.dueAt} /></Field>
          <Field label="Grace period (minutes)" htmlFor="a-grace" hint="Submissions within the grace period aren’t marked late."><Input id="a-grace" type="number" min={0} value={d.gracePeriodMinutes} onChange={(e) => set('gracePeriodMinutes', Number(e.target.value))} /></Field>
          <Field label="Late submissions" htmlFor="a-late"><Select id="a-late" value={d.latePolicy} onChange={(e) => set('latePolicy', e.target.value)}><option value="DISALLOW">Not accepted</option><option value="ALLOW">Accepted, no penalty</option><option value="ALLOW_WITH_PENALTY">Accepted with penalty</option></Select></Field>
          {d.latePolicy === 'ALLOW_WITH_PENALTY' && <Field label="Penalty (% of awarded marks)" htmlFor="a-pen"><Input id="a-pen" type="number" min={0} max={100} value={d.latePenaltyPercent} onChange={(e) => set('latePenaltyPercent', Number(e.target.value))} /></Field>}
          {d.latePolicy !== 'DISALLOW' && <Field label="Hard close" htmlFor="a-close" hint="No submissions after this. Optional." error={errors.closeAt}><Input id="a-close" type="datetime-local" value={toLocalInput(d.closeAt)} onChange={(e) => set('closeAt', fromLocalInput(e.target.value))} /></Field>}
          <Field label="Attempts allowed" htmlFor="a-att" hint="Returning work for revision always grants one more."><Input id="a-att" type="number" min={1} max={20} value={d.maxAttempts} onChange={(e) => set('maxAttempts', Number(e.target.value))} /></Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="How students submit" />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-6">
            <Checkbox label="Typed answer" checked={d.allowTextAnswer} onChange={(e) => set('allowTextAnswer', e.target.checked)} />
            <Checkbox label="File upload" checked={d.allowFileUpload} onChange={(e) => set('allowFileUpload', e.target.checked)} />
          </div>
          {errors.allowTextAnswer && <p role="alert" className="text-sm text-bad-600">{errors.allowTextAnswer}</p>}
          {d.allowFileUpload && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Allowed file types" htmlFor="a-ext" hint="Comma-separated, e.g. pdf, docx, zip, py" error={errors.allowedExtensions}><Input id="a-ext" value={d.allowedExtensions} onChange={(e) => set('allowedExtensions', e.target.value)} /></Field>
              <Field label="Max size per file (MB)" htmlFor="a-size"><Input id="a-size" type="number" min={1} max={200} value={d.maxFileSizeMb} onChange={(e) => set('maxFileSizeMb', Number(e.target.value))} /></Field>
              <Field label="Max files" htmlFor="a-files"><Input id="a-files" type="number" min={1} max={20} value={d.maxFiles} onChange={(e) => set('maxFiles', Number(e.target.value))} /></Field>
            </div>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Questions" description="Optional. Objective questions are graded automatically; written ones are marked by an evaluator." actions={d.questions.length === 0 && <Button size="sm" variant="secondary" disabled={!!submitted} onClick={() => set('questions', [newQuestion()])}><Plus className="h-4 w-4" aria-hidden />Add questions</Button>} />
        {d.questions.length > 0 && <CardBody><QuestionBuilder items={d.questions} onChange={(v) => set('questions', v)} errors={errors} /></CardBody>}
      </Card>
      <Card>
        <CardHeader title="Marking rubric" description="Optional. Criteria must add up to the maximum marks." actions={<span className={rubricTotal && rubricTotal !== d.maxMarks ? 'text-sm font-semibold text-bad-600' : 'text-sm text-muted'}>{d.rubric.length ? `${rubricTotal} / ${d.maxMarks}` : ''}</span>} />
        <CardBody className="space-y-3">
          {d.rubric.map((r, i) => (
            <div key={r.key} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_110px_auto]">
              <Input aria-label={`Criterion ${i + 1} title`} placeholder="e.g. Correctness" value={r.title} onChange={(e) => set('rubric', d.rubric.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
              <Input aria-label={`Criterion ${i + 1} description`} placeholder="What earns full marks" value={r.description} onChange={(e) => set('rubric', d.rubric.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
              <Input aria-label={`Criterion ${i + 1} marks`} type="number" min={0.5} step="0.5" value={r.maxMarks} onChange={(e) => set('rubric', d.rubric.map((x, j) => (j === i ? { ...x, maxMarks: Number(e.target.value) } : x)))} />
              <Button size="icon" variant="ghost" aria-label={`Remove criterion ${i + 1}`} onClick={() => set('rubric', d.rubric.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-bad-600" /></Button>
            </div>
          ))}
          {errors.rubric && <p role="alert" className="text-sm font-medium text-bad-600">{errors.rubric}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={!!submitted} onClick={() => set('rubric', [...d.rubric, { key: Math.random().toString(36), title: '', description: '', maxMarks: 1 }])}><Plus className="h-4 w-4" aria-hidden />Add criterion</Button>
            {d.rubric.length === 0 && (
              <Button size="sm" variant="ghost" disabled={!!submitted} onClick={() => { const m = d.maxMarks; set('rubric', [['Correctness', 0.4], ['Method / approach', 0.3], ['Conceptual understanding', 0.2], ['Presentation / documentation', 0.1]].map(([t, w]) => ({ key: String(t), title: String(t), description: '', maxMarks: Math.round(m * Number(w) * 2) / 2 }))); }}>Use the standard 4-criterion rubric</Button>
            )}
          </div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Evaluation" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Default evaluator" htmlFor="a-ev" hint="New submissions are assigned to this person." error={errors.defaultEvaluatorId}>
            <Select id="a-ev" value={d.defaultEvaluatorId} onChange={(e) => set('defaultEvaluatorId', e.target.value)}>
              <option value="">Any course instructor</option>
              {staff.map((s) => <option key={s.id} value={s.userId}>{s.name} ({s.role.toLowerCase()})</option>)}
            </Select>
          </Field>
          <Field label="Internal assessment component" htmlFor="a-comp" hint={scheme ? `${scheme.name} v${scheme.version}` : 'This course has no assessment scheme.'} error={errors.assessmentComponentId}>
            <Select id="a-comp" value={d.assessmentComponentId} disabled={!scheme} onChange={(e) => set('assessmentComponentId', e.target.value)}>
              <option value="">Not counted in internal marks</option>
              {scheme?.components.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.weight} marks)</option>)}
            </Select>
          </Field>
          <Checkbox className="sm:col-span-2" label="Require moderation before publishing" description="The course owner or HOD must approve marks before students can see them." checked={d.requiresModeration} onChange={(e) => set('requiresModeration', e.target.checked)} />
        </CardBody>
      </Card>
      <div className="sticky bottom-0 -mx-4 flex flex-wrap justify-end gap-2 border-t border-line bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <Button variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button onClick={save} loading={busy}>{existing ? 'Save changes' : 'Create draft'}</Button>
      </div>
    </div>
  );
}
