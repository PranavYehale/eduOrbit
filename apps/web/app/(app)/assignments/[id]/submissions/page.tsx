'use client';
import { useQuery } from '@tanstack/react-query';
import { Download, FileArchive, Search, Send, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { EvalBadge, Notice, QueryView, SubmissionBadge } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader, Stat } from '@/components/ui/page';
import { Segmented } from '@/components/ui/tabs';
import { TableWrap } from '@/components/ui/table';
import { downloadFrom, get, post } from '@/lib/api';
import { fmtDateTime, marks } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { OfferingDetail } from '@/lib/types';

interface Item { student: { id: string; name: string; rollNo: string | null; registrationNo: string | null }; submissionId: string | null; status: string; missing: boolean; attemptCount: number; submittedAt: string | null; isLate: boolean; evaluationStatus: string | null; finalMarks: number | null; autoScore: number | null; evaluator: string | null }
interface Data {
  assignment: { id: string; title: string; maxMarks: number; dueAt: string; status: string; requiresModeration: boolean; offeringId: string };
  summary: { students: number; submitted: number; missing: number; late: number; evaluated: number; awaitingModeration: number; published: number; toEvaluate: number };
  onlyAssigned: boolean;
  items: Item[];
  access: { canEvaluateAll: boolean; canPublish: boolean; canModerate: boolean };
}
type F = 'all' | 'pending' | 'missing' | 'late' | 'PUBLISHED';

function Inner() {
  const { id } = useParams<{ id: string }>();
  const initialF = (useSearchParams().get('status') as F) ?? 'all';
  const [filter, setFilter] = useState<F>(['all', 'pending', 'missing', 'late', 'PUBLISHED'].includes(initialF) ? initialF : 'all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'roll' | 'submittedAt' | 'marks'>('roll');
  const [selected, setSelected] = useState<string[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [evaluatorId, setEvaluatorId] = useState('');
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['submissions', id, filter, search, sort], queryFn: () => get<Data>(`/assignments/${id}/submissions`, { status: filter === 'all' ? undefined : filter, q: search || undefined, sort, order: sort === 'roll' ? 'asc' : 'desc' }) });
  const off = useQuery({ queryKey: ['offering', q.data?.assignment.offeringId], enabled: !!q.data, queryFn: () => get<OfferingDetail>(`/offerings/${q.data!.assignment.offeringId}`) });
  const publish = useAction(() => post<{ published: number }>(`/assignments/${id}/publish-marks`), { success: (r) => `Published marks for ${r.published} student${r.published === 1 ? '' : 's'}`, invalidate: [['submissions', id]] });
  const assign = useAction(() => post<{ assigned: number }>(`/assignments/${id}/evaluators`, { evaluatorId, submissionIds: selected }), { success: (r) => `Assigned ${r.assigned} submission(s)`, invalidate: [['submissions', id]], onSuccess: () => { setAssignOpen(false); setSelected([]); } });

  return (
    <QueryView q={q}>
      {(d) => {
        const s = d.summary;
        const ready = d.assignment.requiresModeration ? d.items.filter((i) => i.evaluationStatus === 'APPROVED').length : d.items.filter((i) => i.evaluationStatus === 'SUBMITTED' || i.evaluationStatus === 'APPROVED').length;
        const pct = s.submitted ? Math.round(((s.submitted - s.toEvaluate) / s.submitted) * 100) : 0;
        const selectable = d.items.filter((i) => i.submissionId);
        return (
          <>
            {confirm.node}
            <PageHeader
              crumbs={[{ label: 'Assignment', href: `/assignments/${id}` }, { label: 'Submissions' }]}
              title={d.assignment.title}
              description={`Due ${fmtDateTime(d.assignment.dueAt)} · ${d.assignment.maxMarks} marks${d.onlyAssigned ? ' · Showing submissions assigned to you' : ''}`}
              actions={
                d.access.canEvaluateAll && (
                  <>
                    <Button variant="secondary" onClick={() => downloadFrom(`/assignments/${id}/marks.csv`)}><Download className="h-4 w-4" aria-hidden />Marks CSV</Button>
                    <Button variant="secondary" onClick={() => downloadFrom(`/assignments/${id}/submissions.zip`)}><FileArchive className="h-4 w-4" aria-hidden />All files (ZIP)</Button>
                    <Button disabled={!ready} loading={publish.isPending} onClick={async () => (await confirm.ask({ title: `Publish marks for ${ready} student${ready === 1 ? '' : 's'}?`, body: 'Students will see their marks and feedback and get a notification. Published marks can only be reopened by the course owner.', confirm: 'Publish marks' })) && publish.mutate(undefined)}>
                      <Send className="h-4 w-4" aria-hidden />Publish {ready || ''} ready
                    </Button>
                  </>
                )
              }
            />
            <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
              <Stat label="Submitted" value={`${s.submitted}/${s.students}`} sub={s.late ? `${s.late} late` : undefined} />
              <Stat label="Missing" value={s.missing} />
              <Stat label="To evaluate" value={s.toEvaluate} />
              {d.assignment.requiresModeration ? <Stat label="Awaiting moderation" value={s.awaitingModeration} /> : <Stat label="Evaluated" value={s.evaluated} />}
              <Stat label="Published" value={s.published} />
            </div>
            {s.submitted > 0 && (
              <div className="mb-5">
                <div className="mb-1 flex justify-between text-xs text-muted"><span>Evaluation progress</span><span className="tabular-nums">{s.submitted - s.toEvaluate} of {s.submitted} evaluated</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Evaluation progress"><div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
              </div>
            )}
            {d.assignment.requiresModeration && d.access.canModerate && s.awaitingModeration > 0 && <Notice tone="info" className="mb-4">{s.awaitingModeration} evaluation(s) are waiting for your moderation. Open a submission to approve or send it back.</Notice>}
            <Card>
              <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
                <Segmented label="Filter" value={filter} onChange={(v) => { setFilter(v); setSelected([]); }} options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'To evaluate' }, { value: 'late', label: 'Late' }, { value: 'missing', label: 'Missing' }, { value: 'PUBLISHED', label: 'Published' }]} />
                <Select aria-label="Sort by" className="h-9 w-auto" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                  <option value="roll">Sort: roll number</option>
                  <option value="submittedAt">Sort: latest submitted</option>
                  <option value="marks">Sort: highest marks</option>
                </Select>
                <div className="relative ml-auto w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                  <Input aria-label="Search students" placeholder="Name or roll number" className="h-9 pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                {d.access.canEvaluateAll && selected.length > 0 && <Button size="sm" variant="secondary" onClick={() => setAssignOpen(true)}><UserCheck className="h-4 w-4" aria-hidden />Assign evaluator ({selected.length})</Button>}
              </div>
              <TableWrap caption="Student submissions">
                <table className="table-base">
                  <thead>
                    <tr>
                      {d.access.canEvaluateAll && <th className="w-8"><input type="checkbox" aria-label="Select all submitted" className="accent-brand-600" checked={selected.length > 0 && selected.length === selectable.length} onChange={(e) => setSelected(e.target.checked ? selectable.map((i) => i.submissionId!) : [])} /></th>}
                      <th>Roll</th><th>Student</th><th>Status</th><th>Submitted</th><th>Evaluation</th><th className="text-right">Marks</th><th>Evaluator</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((i) => (
                      <tr key={i.student.id}>
                        {d.access.canEvaluateAll && <td>{i.submissionId && <input type="checkbox" aria-label={`Select ${i.student.name}`} className="accent-brand-600" checked={selected.includes(i.submissionId)} onChange={(e) => setSelected((x) => (e.target.checked ? [...x, i.submissionId!] : x.filter((y) => y !== i.submissionId)))} />}</td>}
                        <td className="tabular-nums text-muted">{i.student.rollNo ?? '—'}</td>
                        <td className="min-w-[160px] font-medium">{i.student.name}</td>
                        <td><SubmissionBadge status={i.missing ? 'NOT_STARTED' : i.status} /></td>
                        <td className="whitespace-nowrap text-muted">{i.submittedAt ? fmtDateTime(i.submittedAt) : '—'}{i.attemptCount > 1 && <span className="block text-xs">Attempt {i.attemptCount}</span>}</td>
                        <td>{i.submissionId ? <EvalBadge status={i.evaluationStatus} /> : null}</td>
                        <td className="text-right font-semibold tabular-nums">{i.finalMarks != null ? marks(i.finalMarks) : i.autoScore != null ? <span className="font-normal text-muted" title="Auto-graded, not yet reviewed">{marks(i.autoScore)}*</span> : '—'}</td>
                        <td className="text-xs text-muted">{i.evaluator ?? '—'}</td>
                        <td className="text-right">{i.submissionId && <Link href={`/submissions/${i.submissionId}`} className="text-sm font-semibold text-brand-600 hover:underline">{i.evaluationStatus === 'PUBLISHED' ? 'View' : 'Evaluate'}</Link>}</td>
                      </tr>
                    ))}
                    {d.items.length === 0 && <tr><td colSpan={9} className="py-10 text-center text-muted">No students match this filter.</td></tr>}
                  </tbody>
                </table>
              </TableWrap>
            </Card>
            <Dialog open={assignOpen} onOpenChange={setAssignOpen} title="Assign evaluator" description={`${selected.length} submission(s) selected`} footer={<><Button variant="secondary" onClick={() => setAssignOpen(false)}>Cancel</Button><Button disabled={!evaluatorId} loading={assign.isPending} onClick={() => assign.mutate(undefined)}>Assign</Button></>}>
              <Field label="Evaluator" htmlFor="ev-pick" hint="Only course staff can be assigned. Add external examiners as course evaluators first.">
                <Select id="ev-pick" value={evaluatorId} onChange={(e) => setEvaluatorId(e.target.value)}>
                  <option value="">Choose…</option>
                  {off.data?.staff.map((s) => <option key={s.id} value={s.userId}>{s.name} ({s.role.toLowerCase()})</option>)}
                </Select>
              </Field>
            </Dialog>
          </>
        );
      }}
    </QueryView>
  );
}
export default function SubmissionsPage() {
  return <Suspense><Inner /></Suspense>;
}
