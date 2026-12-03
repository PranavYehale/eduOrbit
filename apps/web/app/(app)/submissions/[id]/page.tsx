'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Clock, Download, Eye, History, Paperclip, RotateCcw, Save, Send, ShieldCheck, ShieldX } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AnswerView, correctAnswerText } from '@/components/assess/question-input';
import { CodeView } from '@/components/code';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Badge, EvalBadge, Notice, QueryView, SubmissionBadge } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { ApiError, get, openFile, post, put } from '@/lib/api';
import { bytes, fmtDateTime, marks } from '@/lib/format';
import type { FileRef, Question, RubricCriterion } from '@/lib/types';

interface Ev { id: string; status: string; awardedMarks: number; latePenalty: number; finalMarks: number; questionMarks: Record<string, number> | null; feedback: string | null; moderationNote: string | null; criteria: { criterionId: string; awarded: number; comment: string | null }[] }
interface AttemptT { id: string; attemptNo: number; textAnswer: string | null; answers: Record<string, unknown> | null; isLate: boolean; lateMinutes: number; submittedAt: string; receiptCode: string; contentHash: string; autoScore: number | null; needsManual: boolean; files: FileRef[]; evaluation: Ev | null }
interface Detail {
  submission: { id: string; status: string; attemptCount: number; returnNote: string | null; evaluatorName: string | null };
  student: { name: string; rollNo: string | null; registrationNo: string | null; email: string };
  assignment: { id: string; title: string; kind?: string; maxMarks: number; latePolicy: string; latePenaltyPercent: number; requiresModeration: boolean; offeringId: string; questions: Question[]; rubric: RubricCriterion[]; programmingConfig?: { language: string; starterCode?: string; testCases?: any[] } | null };
  attempts: AttemptT[];
  history: { id: string; action: string; fromMarks: number | null; toMarks: number | null; fromStatus: string | null; toStatus: string | null; reason: string | null; createdAt: string; changedBy: string }[];
  nav: { prev: string | null; next: string | null; position: number; total: number };
  access: { canEvaluate: boolean; canModerate: boolean; canPublish: boolean; canReopen: boolean; canReturn: boolean };
}

export default function EvaluatePage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['submission', id], queryFn: () => get<Detail>(`/submissions/${id}`) });
  return <QueryView q={q}>{(d) => ('student' in d ? <Evaluate d={d} /> : <Notice tone="info">This is your own submission. <Link className="font-semibold text-brand-600" href="/student/results">See your results</Link>.</Notice>)}</QueryView>;
}

function Evaluate({ d }: { d: Detail }) {
  const router = useRouter();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const latest = d.attempts.at(-1);
  const [viewNo, setViewNo] = useState(latest?.attemptNo ?? 1);
  const viewing = d.attempts.find((t) => t.attemptNo === viewNo) ?? latest;
  const ev = latest?.evaluation ?? null;
  const editable = d.access.canEvaluate && (!ev || ev.status === 'DRAFT' || ev.status === 'REJECTED');
  const a = d.assignment;
  const mode: 'rubric' | 'questions' | 'overall' = a.rubric.length ? 'rubric' : a.questions.length ? 'questions' : 'overall';

  const [crit, setCrit] = useState<Record<string, { awarded: string; comment: string }>>({});
  const [qm, setQm] = useState<Record<string, string>>({});
  const [overall, setOverall] = useState('');
  const [feedback, setFeedback] = useState('');
  const [penalty, setPenalty] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | 'return' | 'reopen' | 'reject'>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    setCrit(Object.fromEntries(a.rubric.map((r) => { const c = ev?.criteria.find((x) => x.criterionId === r.id); return [r.id, { awarded: c ? String(c.awarded) : '', comment: c?.comment ?? '' }]; })));
    setQm(Object.fromEntries(a.questions.map((x) => [x.id, ev?.questionMarks?.[x.id] != null ? String(ev.questionMarks[x.id]) : ''])));
    setOverall(ev && mode === 'overall' ? String(ev.awardedMarks) : '');
    setFeedback(ev?.feedback ?? '');
    setPenalty(!ev || ev.latePenalty > 0 || !latest?.isLate);
    setErrors({});
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const awarded = useMemo(() => {
    if (mode === 'rubric') return a.rubric.reduce((s, r) => s + (Number(crit[r.id]?.awarded) || 0), 0);
    if (mode === 'questions') return a.questions.reduce((s, x) => s + (Number(qm[x.id]) || 0), 0);
    return Number(overall) || 0;
  }, [mode, crit, qm, overall, a]);
  const penaltyAmt = latest?.isLate && a.latePolicy === 'ALLOW_WITH_PENALTY' && penalty ? Math.round(awarded * a.latePenaltyPercent) / 100 : 0;
  const final = Math.max(0, Math.round((awarded - penaltyAmt) * 100) / 100);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['submission', d.submission.id] }), qc.invalidateQueries({ queryKey: ['submissions', a.id] })]);
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      await refresh();
      return true;
    } catch (e) {
      setErrors((e as ApiError).fieldErrors ?? {});
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };
  const body = () => ({
    criteria: mode === 'rubric' ? a.rubric.map((r) => ({ criterionId: r.id, awarded: Number(crit[r.id]?.awarded || 0), comment: crit[r.id]?.comment || null })) : [],
    questionMarks: mode === 'questions' ? Object.fromEntries(a.questions.map((x) => [x.id, Number(qm[x.id] || 0)])) : {},
    awardedMarks: mode === 'overall' ? (overall === '' ? null : Number(overall)) : null,
    feedback: feedback || null,
    applyLatePenalty: penalty,
  });
  const validateLocal = () => {
    const e: Record<string, string> = {};
    if (mode === 'rubric') for (const r of a.rubric) { const v = crit[r.id]?.awarded; if (v === '' || v == null) e[`criteria.${r.id}`] = 'Required'; else if (Number(v) > r.maxMarks) e[`criteria.${r.id}`] = `Max ${r.maxMarks}`; else if (Number(v) < 0) e[`criteria.${r.id}`] = 'Must be ≥ 0'; }
    if (mode === 'questions') for (const x of a.questions) { const v = qm[x.id]; if (v === '' || v == null) e[`questionMarks.${x.id}`] = 'Required'; else if (Number(v) > x.marks) e[`questionMarks.${x.id}`] = `Max ${x.marks}`; }
    if (mode === 'overall') { if (overall === '') e.awardedMarks = 'Enter marks'; else if (Number(overall) > a.maxMarks || Number(overall) < 0) e.awardedMarks = `Between 0 and ${a.maxMarks}`; }
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const saveDraft = () => validateLocal() && run('save', () => put(`/submissions/${d.submission.id}/evaluation`, body()), 'Evaluation draft saved');
  const submitEval = async () => {
    if (!validateLocal()) return;
    if (!(await confirm.ask({ title: 'Submit this evaluation?', body: a.requiresModeration ? 'It will be sent to the moderator for approval.' : 'It will be ready to publish to the student.', confirm: 'Submit evaluation' }))) return;
    const ok = await run('submit', async () => { await put(`/submissions/${d.submission.id}/evaluation`, body()); await post(`/submissions/${d.submission.id}/evaluation/submit`); }, 'Evaluation submitted');
    if (ok && d.nav.next) router.push(`/submissions/${d.nav.next}`);
  };
  const err = (k: string) => errors[k];

  return (
    <>
      {confirm.node}
      <PageHeader
        crumbs={[{ label: a.title, href: `/assignments/${a.id}` }, { label: 'Submissions', href: `/assignments/${a.id}/submissions` }, { label: d.student.name }]}
        title={d.student.name}
        description={`${d.student.rollNo ? `Roll ${d.student.rollNo} · ` : ''}${d.student.registrationNo ?? d.student.email}`}
        meta={<><SubmissionBadge status={d.submission.status} /><EvalBadge status={ev?.status ?? null} />{d.submission.evaluatorName && <span className="text-xs text-muted">Evaluator: {d.submission.evaluatorName}</span>}</>}
        actions={
          <div className="flex items-center gap-1">
            <ButtonLink href={d.nav.prev ? `/submissions/${d.nav.prev}` : '#'} variant="secondary" size="sm" aria-disabled={!d.nav.prev} className={!d.nav.prev ? 'pointer-events-none opacity-40' : ''}><ChevronLeft className="h-4 w-4" aria-hidden />Previous</ButtonLink>
            <span className="px-2 text-xs tabular-nums text-muted">{d.nav.position} / {d.nav.total}</span>
            <ButtonLink href={d.nav.next ? `/submissions/${d.nav.next}` : '#'} variant="secondary" size="sm" aria-disabled={!d.nav.next} className={!d.nav.next ? 'pointer-events-none opacity-40' : ''}>Next<ChevronRight className="h-4 w-4" aria-hidden /></ButtonLink>
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {d.attempts.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted">Attempt:</span>
              {d.attempts.map((t) => <Button key={t.id} size="sm" variant={t.attemptNo === viewNo ? 'primary' : 'secondary'} onClick={() => setViewNo(t.attemptNo)}>{t.attemptNo}{t.attemptNo === latest?.attemptNo ? ' (latest)' : ''}</Button>)}
            </div>
          )}
          {viewing && (
            <Card>
              <CardHeader
                title={`Attempt ${viewing.attemptNo}`}
                description={<>Submitted {fmtDateTime(viewing.submittedAt)} · <span className="font-mono">{viewing.receiptCode}</span></>}
                actions={viewing.isLate ? <Badge tone="warn" icon={Clock}>Late by {viewing.lateMinutes >= 60 ? `${Math.round(viewing.lateMinutes / 60)} h` : `${viewing.lateMinutes} min`}</Badge> : <Badge tone="ok">On time</Badge>}
              />
              <CardBody className="space-y-5">
                {viewing.textAnswer && (
                  a.kind === 'PROGRAMMING' || viewing.answers?.codeLanguage ? (
                    <div>
                      <p className="mb-2 text-sm font-semibold text-ink">Student Code Submission</p>
                      <CodeView
                        code={viewing.textAnswer}
                        language={(viewing.answers?.codeLanguage as string) || a.programmingConfig?.language || 'python'}
                        title={`Student Code Solution (${(viewing.answers?.codeLanguage as string) || a.programmingConfig?.language || 'Python'})`}
                        showRun={true}
                      />
                    </div>
                  ) : (
                    <div><p className="mb-1 text-sm font-semibold">Written answer</p><p className="prose-plain rounded-lg bg-canvas px-4 py-3 text-sm">{viewing.textAnswer}</p></div>
                  )
                )}
                {viewing.files.length > 0 && (
                  <div>
                    <p className="mb-2 text-sm font-semibold">Files</p>
                    <ul className="space-y-2">
                      {viewing.files.map((f) => (
                        <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
                          <Paperclip className="h-4 w-4 text-muted" aria-hidden /><span className="min-w-0 flex-1 truncate font-medium">{f.name}</span><span className="text-xs text-muted">{bytes(f.sizeBytes)}</span>
                          <Button size="sm" variant="ghost" onClick={() => openFile(f.id, 'inline').catch((e) => toast.error(e.message))}><Eye className="h-4 w-4" aria-hidden />Preview</Button>
                          <Button size="sm" variant="ghost" onClick={() => openFile(f.id, 'attachment').catch((e) => toast.error(e.message))}><Download className="h-4 w-4" aria-hidden />Download</Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {a.questions.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-sm font-semibold">Answers {viewing.autoScore != null && <span className="font-normal text-muted">· auto-graded {marks(viewing.autoScore)}</span>}</p>
                    {a.questions.map((x, i) => (
                      <div key={x.id} className="rounded-lg border border-line p-3">
                        <p className="text-sm font-medium">{i + 1}. <span className="prose-plain">{x.prompt}</span> <span className="text-muted">({x.marks})</span></p>
                        <div className="mt-2"><AnswerView q={x} value={viewing.answers?.[x.id]} /></div>
                        {!['SHORT_ANSWER', 'LONG_ANSWER'].includes(x.type) && <p className="mt-1 text-xs text-ok-600">Key: {correctAnswerText(x)}</p>}
                      </div>
                    ))}
                  </div>
                )}
                <p className="break-all text-xs text-muted">Content fingerprint: <span className="font-mono">{viewing.contentHash}</span></p>
              </CardBody>
            </Card>
          )}
          {d.history.length > 0 && (
            <Card>
              <CardHeader title="Grade history" description="Every change is recorded and cannot be edited." />
              <ol className="divide-y divide-line">
                {d.history.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-5 py-2.5 text-sm">
                    <History className="h-3.5 w-3.5 self-center text-muted" aria-hidden />
                    <span className="font-medium capitalize">{h.action.replace(/_/g, ' ')}</span>
                    {h.toMarks != null && <span className="tabular-nums">{h.fromMarks != null && h.fromMarks !== h.toMarks ? `${marks(h.fromMarks)} → ` : ''}{marks(h.toMarks)}</span>}
                    <span className="text-muted">by {h.changedBy}</span>
                    <span className="ml-auto text-xs text-muted">{fmtDateTime(h.createdAt)}</span>
                    {h.reason && <p className="w-full pl-6 text-xs text-muted">“{h.reason}”</p>}
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader title="Marking" description={editable ? (ev ? 'Draft — not visible to the student' : 'Not evaluated yet') : `Evaluation ${ev?.status.toLowerCase()}`} />
            <CardBody className="space-y-4">
              {ev?.status === 'REJECTED' && ev.moderationNote && <Notice tone="bad" title="Sent back by moderator">{ev.moderationNote}</Notice>}
              {d.submission.status === 'RETURNED' && <Notice tone="warn" title="Returned to student">{d.submission.returnNote}</Notice>}
              {mode === 'rubric' && a.rubric.map((r) => (
                <div key={r.id} className="space-y-1.5">
                  <div className="flex items-end gap-2">
                    <label htmlFor={`c-${r.id}`} className="flex-1 text-sm font-medium">{r.title}{r.description && <span className="block text-xs font-normal text-muted">{r.description}</span>}</label>
                    <Input id={`c-${r.id}`} type="number" inputMode="decimal" min={0} max={r.maxMarks} step="0.25" className="w-20 text-right" disabled={!editable} invalid={!!err(`criteria.${r.id}`)} value={crit[r.id]?.awarded ?? ''} onChange={(e) => setCrit((x) => ({ ...x, [r.id]: { ...x[r.id], awarded: e.target.value } }))} />
                    <span className="w-10 pb-2.5 text-sm text-muted">/ {r.maxMarks}</span>
                  </div>
                  {err(`criteria.${r.id}`) && <p role="alert" className="text-xs text-bad-600">{err(`criteria.${r.id}`)}</p>}
                  <Input aria-label={`Comment for ${r.title}`} placeholder="Comment (optional)" className="h-9 text-xs" disabled={!editable} value={crit[r.id]?.comment ?? ''} onChange={(e) => setCrit((x) => ({ ...x, [r.id]: { ...x[r.id], comment: e.target.value } }))} />
                </div>
              ))}
              {mode === 'questions' && a.questions.map((x, i) => (
                <div key={x.id} className="flex items-center gap-2">
                  <label htmlFor={`q-${x.id}`} className="flex-1 truncate text-sm">Q{i + 1}. {x.prompt}</label>
                  <Input id={`q-${x.id}`} type="number" step="0.25" max={x.marks} className="w-20 text-right" disabled={!editable} invalid={!!err(`questionMarks.${x.id}`)} value={qm[x.id] ?? ''} onChange={(e) => setQm((m) => ({ ...m, [x.id]: e.target.value }))} />
                  <span className="w-10 text-sm text-muted">/ {x.marks}</span>
                </div>
              ))}
              {mode === 'overall' && (
                <Field label={`Marks (out of ${a.maxMarks})`} htmlFor="overall" error={err('awardedMarks')}>
                  <Input id="overall" type="number" step="0.25" min={0} max={a.maxMarks} disabled={!editable} value={overall} onChange={(e) => setOverall(e.target.value)} invalid={!!err('awardedMarks')} />
                </Field>
              )}
              {latest?.isLate && a.latePolicy === 'ALLOW_WITH_PENALTY' && <Checkbox label={`Apply ${a.latePenaltyPercent}% late penalty`} checked={penalty} disabled={!editable} onChange={(e) => setPenalty(e.target.checked)} />}
              <div className="rounded-lg bg-canvas px-4 py-3">
                <div className="flex items-baseline justify-between text-sm"><span className="text-muted">Awarded</span><span className="tabular-nums">{marks(editable ? awarded : ev?.awardedMarks)}</span></div>
                {(editable ? penaltyAmt : ev?.latePenalty ?? 0) > 0 && <div className="flex items-baseline justify-between text-sm text-amber-700"><span>Late penalty</span><span className="tabular-nums">−{marks(editable ? penaltyAmt : ev?.latePenalty)}</span></div>}
                <div className="mt-1 flex items-baseline justify-between border-t border-line pt-2"><span className="font-semibold">Final</span><span className="text-xl font-bold tabular-nums">{marks(editable ? final : ev?.finalMarks)} <span className="text-sm font-normal text-muted">/ {a.maxMarks}</span></span></div>
                {editable && awarded > a.maxMarks && <p role="alert" className="mt-1 text-xs text-bad-600">Total exceeds maximum marks.</p>}
              </div>
              <Field label="Feedback to student" htmlFor="fb"><Textarea id="fb" rows={5} disabled={!editable} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></Field>
              {editable && (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={submitEval} loading={busy === 'submit'}><Send className="h-4 w-4" aria-hidden />Submit{d.nav.next ? ' & next' : ''}</Button>
                  <Button variant="secondary" onClick={saveDraft} loading={busy === 'save'}><Save className="h-4 w-4" aria-hidden />Save draft</Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                {a.requiresModeration && ev?.status === 'SUBMITTED' && d.access.canModerate && (
                  <>
                    <Button size="sm" variant="secondary" loading={busy === 'approve'} onClick={() => run('approve', () => post(`/submissions/${d.submission.id}/evaluation/moderate`, { decision: 'APPROVE' }), 'Approved')}><ShieldCheck className="h-4 w-4 text-ok-600" aria-hidden />Approve</Button>
                    <Button size="sm" variant="secondary" onClick={() => { setNote(''); setDialog('reject'); }}><ShieldX className="h-4 w-4 text-bad-600" aria-hidden />Send back</Button>
                  </>
                )}
                {d.access.canPublish && (ev?.status === 'APPROVED' || (ev?.status === 'SUBMITTED' && !a.requiresModeration)) && (
                  <Button size="sm" loading={busy === 'publish'} onClick={async () => (await confirm.ask({ title: 'Publish this result?', body: 'The student will see the marks and feedback immediately.', confirm: 'Publish' })) && run('publish', () => post(`/assignments/${a.id}/publish-marks`, { submissionIds: [d.submission.id] }), 'Marks published')}><Send className="h-4 w-4" aria-hidden />Publish to student</Button>
                )}
                {d.access.canReturn && latest && ev?.status !== 'PUBLISHED' && d.submission.status !== 'RETURNED' && <Button size="sm" variant="ghost" onClick={() => { setNote(''); setDialog('return'); }}><RotateCcw className="h-4 w-4" aria-hidden />Return for revision</Button>}
                {ev && ev.status !== 'DRAFT' && ev.status !== 'REJECTED' && (ev.status !== 'PUBLISHED' || d.access.canReopen) && (d.access.canEvaluate || d.access.canReopen) && <Button size="sm" variant="ghost" onClick={() => { setNote(''); setDialog('reopen'); }}>Reopen marks</Button>}
              </div>
            </CardBody>
          </Card>
          <p className="mt-3 text-center text-xs text-muted"><Link href={`/assignments/${a.id}/submissions`} className="hover:text-brand-600">Back to all submissions</Link></p>
        </aside>
      </div>
      <Dialog
        open={!!dialog}
        onOpenChange={(v) => !v && setDialog(null)}
        title={dialog === 'return' ? 'Return for revision' : dialog === 'reopen' ? 'Reopen marks' : 'Send back to evaluator'}
        description={dialog === 'return' ? 'The student gets one more attempt and sees your note.' : dialog === 'reopen' ? 'The evaluation goes back to draft. The reason is kept in the grade history.' : 'The evaluator will be notified with your note.'}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button disabled={note.trim().length < (dialog === 'reopen' ? 5 : 3)} loading={!!busy} onClick={async () => {
          const ok = dialog === 'return' ? await run('return', () => post(`/submissions/${d.submission.id}/return`, { note }), 'Returned to student')
            : dialog === 'reopen' ? await run('reopen', () => post(`/submissions/${d.submission.id}/evaluation/reopen`, { reason: note }), 'Marks reopened')
            : await run('reject', () => post(`/submissions/${d.submission.id}/evaluation/moderate`, { decision: 'REJECT', note }), 'Sent back to evaluator');
          if (ok) setDialog(null);
        }}>Confirm</Button></>}
      >
        <Field label={dialog === 'reopen' ? 'Reason' : 'Note'} htmlFor="dlg-note"><Textarea id="dlg-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Dialog>
    </>
  );
}
