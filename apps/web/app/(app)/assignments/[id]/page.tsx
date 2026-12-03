'use client';
import { ASSIGNMENT_KIND_LABELS, type AssignmentKind } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ClipboardCheck, Pencil, Send, Upload } from 'lucide-react';
import { useParams } from 'next/navigation';
import { StudentSubmission } from '@/components/assess/student-submission';
import { correctAnswerText } from '@/components/assess/question-input';
import { CodeView } from '@/components/code';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/dialog';
import { Badge, Notice, QueryView, StateBadge } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { get, post } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { Assignment } from '@/lib/types';

export default function AssignmentPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['assignment', id], queryFn: () => get<Assignment>(`/assignments/${id}`) });
  const confirm = useConfirm();
  const transition = useAction((to: 'publish' | 'close' | 'archive') => post(`/assignments/${id}/${to}`), { success: (_) => 'Assignment updated', invalidate: [['assignment', id], ['assignments']] });
  return (
    <QueryView q={q}>
      {(a) => {
        const staff = a.access.canManage || a.access.isOverseer || a.access.isEvaluator;
        const late = a.latePolicy === 'DISALLOW' ? 'Late submissions not accepted' : a.latePolicy === 'ALLOW_WITH_PENALTY' ? `Late allowed, −${a.latePenaltyPercent}%` : 'Late submissions allowed';
        return (
          <>
            {confirm.node}
            <PageHeader
              crumbs={[{ label: a.offering.title, href: `/courses/${a.offering.id}/assignments` }, { label: a.title }]}
              title={a.title}
              meta={
                <>
                  <Badge tone="brand">{ASSIGNMENT_KIND_LABELS[a.kind as AssignmentKind] ?? a.kind}</Badge>
                  {staff && <StateBadge status={a.status} />}
                  {a.requiresModeration && <Badge tone="violet">Moderated</Badge>}
                  {a.component && <Badge>{a.component.name}</Badge>}
                </>
              }
              actions={
                a.access.canManage ? (
                  <>
                    <ButtonLink href={`/assignments/${a.id}/edit`} variant="secondary"><Pencil className="h-4 w-4" aria-hidden />Edit</ButtonLink>
                    {a.status === 'DRAFT' && <Button loading={transition.isPending} onClick={async () => (await confirm.ask({ title: 'Publish this assignment?', body: 'Enrolled students will be notified and can start submitting.', confirm: 'Publish' })) && transition.mutate('publish')}><Send className="h-4 w-4" aria-hidden />Publish</Button>}
                    {a.status === 'PUBLISHED' && <Button variant="secondary" onClick={async () => (await confirm.ask({ title: 'Close submissions?', body: 'Students will no longer be able to submit. You can reopen it later.', confirm: 'Close' })) && transition.mutate('close')}>Close submissions</Button>}
                    {a.status === 'CLOSED' && <Button variant="secondary" onClick={() => transition.mutate('publish')}>Reopen submissions</Button>}
                    {a.status !== 'DRAFT' && <ButtonLink href={`/assignments/${a.id}/submissions`}><ClipboardCheck className="h-4 w-4" aria-hidden />Submissions</ButtonLink>}
                  </>
                ) : staff ? (
                  <ButtonLink href={`/assignments/${a.id}/submissions`}><ClipboardCheck className="h-4 w-4" aria-hidden />Submissions</ButtonLink>
                ) : null
              }
            />
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <Card>
                  <CardHeader title="Instructions" />
                  <CardBody>
                    {a.instructions ? <p className="prose-plain text-sm">{a.instructions}</p> : <p className="text-sm text-muted">No additional instructions.</p>}
                  </CardBody>
                </Card>
                {staff && a.kind === 'PROGRAMMING' && a.programmingConfig && (
                  <Card>
                    <CardHeader title="Programming Template & Test Cases" description={`Configured for ${a.programmingConfig.language.toUpperCase()}`} />
                    <CardBody className="space-y-4">
                      {a.programmingConfig.starterCode && (
                        <div>
                          <p className="mb-2 text-xs font-semibold text-muted">Starter Code Template</p>
                          <CodeView code={a.programmingConfig.starterCode} language={a.programmingConfig.language} showRun={true} />
                        </div>
                      )}
                      {(a.programmingConfig.testCases ?? []).length > 0 && (
                        <div>
                          <p className="mb-2 text-xs font-semibold text-muted">Sample Test Cases</p>
                          <div className="space-y-2">
                            {a.programmingConfig.testCases!.map((tc, idx) => (
                              <div key={idx} className="rounded-lg border border-line bg-canvas p-3 text-xs font-mono">
                                <div className="mb-1 font-semibold text-ink">Test Case #{idx + 1} {tc.description ? `· ${tc.description}` : ''}</div>
                                <div className="grid gap-2 sm:grid-cols-2">
                                  <div><span className="text-muted">Input: </span>{tc.input || '(none)'}</div>
                                  <div><span className="text-muted">Expected: </span><span className="text-ok-600">{tc.expected}</span></div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardBody>
                  </Card>
                )}
                {a.access.isLearner && <StudentSubmission a={a} />}
                {staff && a.questions.length > 0 && (
                  <Card>
                    <CardHeader title="Questions" description={a.access.canManage ? 'Answer keys are visible to course staff only.' : undefined} />
                    <ol className="divide-y divide-line">
                      {a.questions.map((x, i) => (
                        <li key={x.id} className="px-5 py-3 text-sm">
                          <p className="font-medium">{i + 1}. <span className="prose-plain">{x.prompt}</span> <span className="text-muted">({x.marks})</span></p>
                          {a.access.canManage && <p className="mt-1 text-xs text-ok-600">Answer: {correctAnswerText(x)}</p>}
                        </li>
                      ))}
                    </ol>
                  </Card>
                )}
              </div>
              <div className="space-y-6">
                <Card>
                  <CardHeader title="Details" />
                  <CardBody>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                      <dt className="text-muted">Maximum marks</dt><dd className="font-semibold">{a.maxMarks}</dd>
                      {a.startAt && <><dt className="text-muted">Opens</dt><dd>{fmtDateTime(a.startAt)}</dd></>}
                      <dt className="text-muted">Due</dt><dd className="font-semibold">{fmtDateTime(a.dueAt)}{a.gracePeriodMinutes > 0 && <span className="block text-xs font-normal text-muted">+{a.gracePeriodMinutes} min grace</span>}</dd>
                      {a.closeAt && <><dt className="text-muted">Hard close</dt><dd>{fmtDateTime(a.closeAt)}</dd></>}
                      <dt className="text-muted">Late policy</dt><dd>{late}</dd>
                      <dt className="text-muted">Attempts</dt><dd>{a.maxAttempts}</dd>
                      {a.unitTitle && <><dt className="text-muted">Unit</dt><dd>{a.unitTitle}</dd></>}
                      <dt className="text-muted">Submit as</dt><dd>{[a.kind === 'PROGRAMMING' ? 'code solution' : null, a.questions.length ? 'answers to questions' : null, a.allowTextAnswer ? 'typed answer' : null, a.allowFileUpload ? 'file upload' : null].filter(Boolean).join(', ')}</dd>
                      {a.allowFileUpload && <><dt className="text-muted">File types</dt><dd className="flex items-center gap-1"><Upload className="h-3.5 w-3.5 text-muted" aria-hidden />{a.allowedExtensions.join(', ')} · ≤ {a.maxFileSizeMb} MB</dd></>}
                    </dl>
                  </CardBody>
                </Card>
                {a.rubric.length > 0 && (
                  <Card>
                    <CardHeader title="Marking rubric" />
                    <ul className="divide-y divide-line">
                      {a.rubric.map((r) => (
                        <li key={r.id} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                          <span><span className="font-medium">{r.title}</span>{r.description && <span className="block text-xs text-muted">{r.description}</span>}</span>
                          <span className="tabular-nums text-muted">{r.maxMarks}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
                {a.status === 'DRAFT' && a.access.canManage && <Notice tone="warn" title="Draft"><span className="flex items-center gap-1"><CalendarClock className="h-4 w-4" aria-hidden />Students can’t see this until you publish it.</span></Notice>}
              </div>
            </div>
          </>
        );
      }}
    </QueryView>
  );
}
