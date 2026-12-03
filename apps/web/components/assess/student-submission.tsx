'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileUp, Paperclip, Receipt, Save, Send, X } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Badge, Notice, QueryView, SubmissionBadge } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/form';
import { ApiError, get, openFile, post, put, uploadFile } from '@/lib/api';
import { bytes, fmtDateTime, marks, relative } from '@/lib/format';
import type { Assignment, Attempt, FileRef } from '@/lib/types';
import { QuestionInput } from './question-input';
import { CodeStudio, CodeView, getLanguage } from '@/components/code';

interface Mine {
  submissionId: string | null;
  status: string;
  returnNote: string | null;
  attempts: Attempt[];
  draft: Attempt | null;
  eligibility: { canEdit: boolean; canSubmit: boolean; reason: string | null; isLateNow: boolean; effectiveDueAt: string; hardCloseAt: string | null; attemptsUsed: number; attemptsAllowed: number };
  result: { awardedMarks: number; latePenalty: number; finalMarks: number; maxMarks: number; feedback: string | null; criteria: { title: string; maxMarks: number; awarded: number; comment: string | null }[]; publishedAt: string; questionMarks: Record<string, number> | null } | null;
}
interface ReceiptT { receiptCode: string; attemptNo: number; submittedAt: string; isLate: boolean; lateMinutes: number; contentHash: string; assignment: string; course: string; files: { name: string; sizeBytes: number; sha256: string }[] }

export function StudentSubmission({ a }: { a: Assignment }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['my-submission', a.id], queryFn: () => get<Mine>(`/assignments/${a.id}/my-submission`) });
  const [text, setText] = useState('');
  const [codeLanguage, setCodeLanguage] = useState<string>(a.programmingConfig?.language ?? 'python');
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [files, setFiles] = useState<FileRef[]>([]);
  const [uploading, setUploading] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptT | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const loaded = useRef(false);

  useEffect(() => {
    if (!q.data || loaded.current) return;
    loaded.current = true;
    const src = q.data.draft ?? (q.data.status === 'RETURNED' ? q.data.attempts.at(-1) : null);
    if (src) {
      setText(src.textAnswer ?? '');
      setAnswers((src.answers as Record<string, unknown>) ?? {});
      if (src.answers?.codeLanguage) setCodeLanguage(src.answers.codeLanguage as string);
      setFiles(q.data.draft?.files ?? []);
    } else if (a.kind === 'PROGRAMMING' && !text) {
      setText(a.programmingConfig?.starterCode || getLanguage(a.programmingConfig?.language).boilerplate);
    }
  }, [q.data, a]);

  // Warn before leaving with unsaved work.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const body = useMemo(
    () => ({
      textAnswer: (a.allowTextAnswer || a.kind === 'PROGRAMMING') ? text || null : null,
      answers: {
        ...(a.questions.length ? answers : {}),
        ...(a.kind === 'PROGRAMMING' ? { codeLanguage } : {}),
      },
      fileIds: files.map((f) => f.id),
    }),
    [a, text, answers, files, codeLanguage]
  );

  const onPick = async (list: FileList | null) => {
    if (!list) return;
    setFileError(null);
    const picked = Array.from(list);
    if (files.length + picked.length > a.maxFiles) return setFileError(`You can attach at most ${a.maxFiles} file${a.maxFiles > 1 ? 's' : ''}.`);
    for (const f of picked) {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      if (!a.allowedExtensions.includes(ext)) return setFileError(`.${ext} files aren’t accepted. Allowed: ${a.allowedExtensions.join(', ')}.`);
      if (f.size > a.maxFileSizeMb * 1024 * 1024) return setFileError(`${f.name} is larger than ${a.maxFileSizeMb} MB.`);
    }
    for (const f of picked) {
      setUploading((n) => n + 1);
      try {
        const r = await uploadFile(f, { purpose: 'SUBMISSION', assignmentId: a.id });
        setFiles((x) => [...x, { id: r.id, name: r.name, mimeType: r.mimeType, sizeBytes: r.sizeBytes, sha256: r.sha256 }]);
        setDirty(true);
      } catch (e) {
        setFileError(`${f.name}: ${(e as Error).message}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const saveDraft = async () => {
    setSaving(true);
    try {
      await put(`/assignments/${a.id}/my-submission/draft`, body);
      setDirty(false);
      toast.success('Draft saved');
      qc.invalidateQueries({ queryKey: ['my-submission', a.id] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const submit = async (m: Mine) => {
    const ok = await confirm.ask({
      title: 'Submit this assignment?',
      body: `${m.eligibility.isLateNow ? 'The deadline has passed — this will be recorded as a late submission. ' : ''}${m.eligibility.attemptsAllowed - m.eligibility.attemptsUsed <= 1 && m.status !== 'RETURNED' ? 'This is your final attempt; you won’t be able to change it afterwards.' : 'You can view this attempt in your submission history.'}`,
      confirm: 'Submit',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const r = await post<{ receipt: ReceiptT }>(`/assignments/${a.id}/my-submission/submit`, body);
      setReceipt(r.receipt);
      setDirty(false);
      await Promise.all([qc.invalidateQueries({ queryKey: ['my-submission', a.id] }), qc.invalidateQueries({ queryKey: ['offering', a.offeringId] }), qc.invalidateQueries({ queryKey: ['dashboard'] })]);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <QueryView q={q}>
      {(m) => {
        const e = m.eligibility;
        const editable = e.canEdit;
        return (
          <div className="space-y-6">
            {confirm.node}
            <div className="flex flex-wrap items-center gap-2">
              <SubmissionBadge status={m.status} />
              <span className="text-sm text-muted">Attempts used: {e.attemptsUsed} of {e.attemptsAllowed}</span>
            </div>
            {m.status === 'RETURNED' && m.returnNote && <Notice tone="warn" title="Returned for revision">{m.returnNote}</Notice>}
            {!editable && e.reason && m.status !== 'PUBLISHED' && <Notice tone={m.attempts.length ? 'info' : 'bad'}>{e.reason}</Notice>}
            {editable && e.isLateNow && (
              <Notice tone="warn" title="The deadline has passed">
                Late submissions are accepted{a.latePolicy === 'ALLOW_WITH_PENALTY' ? ` with a ${a.latePenaltyPercent}% penalty` : ''}{e.hardCloseAt ? ` until ${fmtDateTime(e.hardCloseAt)}` : ''}.
              </Notice>
            )}

            {m.result && <ResultCard r={m.result} />}

            {editable && (
              <Card>
                <CardHeader title={m.status === 'RETURNED' ? 'Revise and resubmit' : 'Your answer'} description={`Due ${fmtDateTime(e.effectiveDueAt)} IST (${relative(e.effectiveDueAt)})`} />
                <CardBody className="space-y-5">
                  {a.questions.length > 0 && (
                    <div className="space-y-3">
                      {a.questions.map((qq, i) => (
                        <QuestionInput key={qq.id} q={qq} number={i + 1} value={answers[qq.id]} onChange={(v) => { setAnswers((x) => ({ ...x, [qq.id]: v })); setDirty(true); }} />
                      ))}
                    </div>
                  )}
                  {a.kind === 'PROGRAMMING' ? (
                    <div className="space-y-2">
                      <label className="text-sm font-semibold text-ink block">
                        Code Solution
                      </label>
                      <CodeStudio
                        code={text}
                        onChange={(v) => { setText(v); setDirty(true); }}
                        language={codeLanguage}
                        onLanguageChange={(l) => { setCodeLanguage(l); setDirty(true); }}
                        starterCode={a.programmingConfig?.starterCode}
                        testCases={a.programmingConfig?.testCases}
                      />
                    </div>
                  ) : a.allowTextAnswer && (
                    <div>
                      <label htmlFor="answer" className="text-sm font-semibold">Written answer</label>
                      <Textarea id="answer" rows={8} className="mt-1.5" value={text} onChange={(ev) => { setText(ev.target.value); setDirty(true); }} placeholder="Type your answer here…" />
                    </div>
                  )}
                  {a.allowFileUpload && (
                    <div>
                      <p className="text-sm font-semibold">Files</p>
                      <p className="text-xs text-muted">Accepted: {a.allowedExtensions.map((x) => `.${x}`).join(', ')} · up to {a.maxFileSizeMb} MB each · max {a.maxFiles} file{a.maxFiles > 1 ? 's' : ''}</p>
                      <ul className="mt-2 space-y-2">
                        {files.map((f) => (
                          <li key={f.id} className="flex items-center gap-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm">
                            <Paperclip className="h-4 w-4 text-muted" aria-hidden />
                            <button className="min-w-0 flex-1 truncate text-left hover:text-brand-600" onClick={() => openFile(f.id)}>{f.name}</button>
                            <span className="text-xs text-muted">{bytes(f.sizeBytes)}</span>
                            <Button size="icon" variant="ghost" aria-label={`Remove ${f.name}`} onClick={() => { setFiles((x) => x.filter((y) => y.id !== f.id)); setDirty(true); }}><X className="h-4 w-4" /></Button>
                          </li>
                        ))}
                      </ul>
                      {files.length < a.maxFiles && (
                        <label className="mt-2 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line-strong px-4 py-6 text-center hover:border-brand-500 hover:bg-brand-50/40">
                          <FileUp className="h-6 w-6 text-brand-600" aria-hidden />
                          <span className="text-sm font-semibold">{uploading ? 'Uploading…' : 'Choose files to upload'}</span>
                          <span className="text-xs text-muted">Files are checked on the server before they’re accepted.</span>
                          <input ref={inputRef} type="file" multiple={a.maxFiles > 1} accept={a.allowedExtensions.map((x) => `.${x}`).join(',')} className="sr-only" onChange={(ev) => onPick(ev.target.files)} />
                        </label>
                      )}
                      {fileError && <p role="alert" className="mt-2 text-sm font-medium text-bad-600">{fileError}</p>}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                    <Button onClick={() => submit(m)} loading={saving} disabled={uploading > 0}><Send className="h-4 w-4" aria-hidden />{m.status === 'RETURNED' ? 'Resubmit' : 'Submit'}</Button>
                    <Button variant="secondary" onClick={saveDraft} disabled={saving || uploading > 0}><Save className="h-4 w-4" aria-hidden />Save draft</Button>
                    {m.draft?.updatedAt && !dirty && <span className="text-xs text-muted">Draft saved {relative(m.draft.updatedAt)}</span>}
                    {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
                  </div>
                </CardBody>
              </Card>
            )}

            {m.attempts.length > 0 && (
              <Card>
                <CardHeader title="Submission history" description="Every attempt is kept. Receipt codes and content fingerprints let you prove what you submitted." />
                <ol className="divide-y divide-line">
                  {[...m.attempts].reverse().map((t) => (
                    <li key={t.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">Attempt {t.attemptNo}</span>
                        <span className="text-sm text-muted">{fmtDateTime(t.submittedAt)}</span>
                        {t.isLate && <Badge tone="warn" icon={Clock}>Late by {Math.round(t.lateMinutes / 60) >= 1 ? `${Math.round(t.lateMinutes / 60)} h` : `${t.lateMinutes} min`}</Badge>}
                        <span className="ml-auto inline-flex items-center gap-1 font-mono text-xs text-muted"><Receipt className="h-3.5 w-3.5" aria-hidden />{t.receiptCode}</span>
                      </div>
                      {t.textAnswer && (
                        a.kind === 'PROGRAMMING' ? (
                          <div className="mt-3">
                            <CodeView
                              code={t.textAnswer}
                              language={(t.answers?.codeLanguage as string) || a.programmingConfig?.language || 'python'}
                              title={`Submitted Code (Attempt ${t.attemptNo})`}
                              showRun={true}
                            />
                          </div>
                        ) : (
                          <p className="prose-plain mt-2 line-clamp-4 rounded-lg bg-canvas px-3 py-2 text-sm">{t.textAnswer}</p>
                        )
                      )}
                      {t.files.length > 0 && (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {t.files.map((f) => <li key={f.id}><button className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs hover:border-brand-500" onClick={() => openFile(f.id)}><Paperclip className="h-3.5 w-3.5" aria-hidden />{f.name}</button></li>)}
                        </ul>
                      )}
                    </li>
                  ))}
                </ol>
              </Card>
            )}

            <Dialog open={!!receipt} onOpenChange={(v) => !v && setReceipt(null)} title="Submission received" footer={<Button onClick={() => setReceipt(null)}>Done</Button>}>
              {receipt && (
                <div className="space-y-3 text-sm">
                  <p className="flex items-center gap-2 font-semibold text-ok-600"><CheckCircle2 className="h-5 w-5" aria-hidden />{receipt.isLate ? 'Submitted late' : 'Submitted on time'}</p>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                    <dt className="text-muted">Receipt</dt><dd className="font-mono font-semibold">{receipt.receiptCode}</dd>
                    <dt className="text-muted">Assignment</dt><dd>{receipt.assignment}</dd>
                    <dt className="text-muted">Course</dt><dd>{receipt.course}</dd>
                    <dt className="text-muted">Attempt</dt><dd>{receipt.attemptNo}</dd>
                    <dt className="text-muted">Time</dt><dd>{fmtDateTime(receipt.submittedAt)} IST</dd>
                    {receipt.files.map((f) => (<Fragment key={f.sha256}><dt className="text-muted">File</dt><dd>{f.name} · {bytes(f.sizeBytes)}</dd></Fragment>))}
                    <dt className="text-muted">Fingerprint</dt><dd className="break-all font-mono text-xs">{receipt.contentHash}</dd>
                  </dl>
                  <p className="text-xs text-muted">A copy is in your notifications. Keep the receipt code for your records.</p>
                </div>
              )}
            </Dialog>
          </div>
        );
      }}
    </QueryView>
  );
}

function ResultCard({ r }: { r: NonNullable<Mine['result']> }) {
  return (
    <Card className="border-ok-600/30">
      <CardHeader title="Your result" description={`Published ${fmtDateTime(r.publishedAt)}`} actions={<p className="text-2xl font-bold tabular-nums">{marks(r.finalMarks)}<span className="text-base font-medium text-muted"> / {marks(r.maxMarks)}</span></p>} />
      <CardBody className="space-y-4">
        {r.latePenalty > 0 && <p className="text-sm text-amber-700">Awarded {marks(r.awardedMarks)}, minus a late penalty of {marks(r.latePenalty)}.</p>}
        {r.criteria.length > 0 && (
          <table className="table-base">
            <thead><tr><th>Criterion</th><th className="text-right">Marks</th><th>Comment</th></tr></thead>
            <tbody>
              {r.criteria.map((c) => (
                <tr key={c.title}><td className="font-medium">{c.title}</td><td className="text-right tabular-nums">{marks(c.awarded)} / {marks(c.maxMarks)}</td><td className="text-muted">{c.comment ?? '—'}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        {r.feedback && <div><p className="text-sm font-semibold">Feedback</p><p className="prose-plain mt-1 text-sm">{r.feedback}</p></div>}
      </CardBody>
    </Card>
  );
}
