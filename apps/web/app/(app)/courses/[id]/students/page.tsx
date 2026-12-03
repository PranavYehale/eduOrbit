'use client';
import { useQuery } from '@tanstack/react-query';
import { Check, Search, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { useOffering } from '@/components/course/context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Badge, QueryView } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { OrbitProgress } from '@/components/ui/orbit';
import { Segmented } from '@/components/ui/tabs';
import { Pagination, TableWrap } from '@/components/ui/table';
import { get, patch, post } from '@/lib/api';
import { fmtDate, relative } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { Page } from '@/lib/types';

interface Row { enrollmentId: string; status: string; source: string; enrolledAt: string; lastAccessAt: string | null; student: { id: string; name: string; email?: string; rollNo: string | null; registrationNo: string | null }; progress: number | null }
const TONE: Record<string, 'ok' | 'warn' | 'bad' | 'neutral'> = { ACTIVE: 'ok', PENDING: 'warn', REJECTED: 'bad', WITHDRAWN: 'neutral', COMPLETED: 'ok', APPROVED: 'ok' };

export default function Students() {
  const o = useOffering();
  const [status, setStatus] = useState<'ACTIVE' | 'PENDING' | 'WITHDRAWN' | 'COMPLETED'>(o.pendingCount && o.access.canAdminister ? 'PENDING' : 'ACTIVE');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [ids, setIds] = useState('');
  const [results, setResults] = useState<{ identifier: string; result: string }[] | null>(null);
  const list = useQuery({ queryKey: ['roster', o.id, status, q, page], queryFn: () => get<Page<Row>>(`/offerings/${o.id}/students`, { status, q, page, pageSize: 25 }) });
  const decide = useAction(({ id, s }: { id: string; s: string }) => patch(`/offerings/${o.id}/enrollments/${id}`, { status: s }), { success: 'Enrollment updated', invalidate: [['roster', o.id], ['offering', o.id]] });
  const add = useAction(() => post<{ results: { identifier: string; result: string }[] }>(`/offerings/${o.id}/students`, { identifiers: ids.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean) }), { invalidate: [['roster', o.id], ['offering', o.id]], onSuccess: (r) => setResults(r.results) });
  const canEnroll = o.access.canAdminister;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label="Enrollment status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'PENDING', label: 'Requests', count: o.pendingCount || undefined }, { value: 'COMPLETED', label: 'Completed' }, { value: 'WITHDRAWN', label: 'Withdrawn' }]} />
        <div className="relative ml-auto w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><Input aria-label="Search students" placeholder="Name, roll or registration no." className="pl-9" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        {canEnroll && <Button onClick={() => { setResults(null); setIds(''); setAddOpen(true); }}><UserPlus className="h-4 w-4" aria-hidden />Add students</Button>}
      </div>
      <QueryView q={list}>
        {(d) => (
          <Card>
            <TableWrap caption="Students">
              <table className="table-base">
                <thead><tr><th>Roll</th><th>Student</th><th>Registration no.</th><th>Status</th><th>Joined</th><th>Last visit</th><th>Progress</th>{canEnroll && <th />}</tr></thead>
                <tbody>
                  {d.items.map((r) => (
                    <tr key={r.enrollmentId}>
                      <td className="tabular-nums text-muted">{r.student.rollNo ?? '—'}</td>
                      <td className="min-w-[180px]"><span className="font-medium">{r.student.name}</span>{r.student.email && <span className="block text-xs text-muted">{r.student.email}</span>}</td>
                      <td className="text-muted">{r.student.registrationNo ?? '—'}</td>
                      <td><Badge tone={TONE[r.status]}>{r.status.toLowerCase()}</Badge><span className="block text-xs text-muted">via {r.source.toLowerCase()}</span></td>
                      <td className="whitespace-nowrap text-muted">{fmtDate(r.enrolledAt)}</td>
                      <td className="whitespace-nowrap text-muted">{r.lastAccessAt ? relative(r.lastAccessAt) : 'Never'}</td>
                      <td>{r.status === 'ACTIVE' || r.status === 'COMPLETED' ? <OrbitProgress value={r.progress} size={40} stroke={4} /> : '—'}</td>
                      {canEnroll && (
                        <td className="whitespace-nowrap text-right">
                          {r.status === 'PENDING' && <><Button size="sm" variant="secondary" onClick={() => decide.mutate({ id: r.enrollmentId, s: 'ACTIVE' })}><Check className="h-4 w-4 text-ok-600" aria-hidden />Approve</Button> <Button size="sm" variant="ghost" onClick={() => decide.mutate({ id: r.enrollmentId, s: 'REJECTED' })}><X className="h-4 w-4 text-bad-600" aria-hidden />Decline</Button></>}
                          {r.status === 'ACTIVE' && <Select aria-label={`Change status for ${r.student.name}`} className="h-8 w-36 text-xs" value="" onChange={(e) => e.target.value && decide.mutate({ id: r.enrollmentId, s: e.target.value })}><option value="">Change…</option><option value="COMPLETED">Mark completed</option><option value="WITHDRAWN">Withdraw</option></Select>}
                          {(r.status === 'WITHDRAWN' || r.status === 'COMPLETED') && <Button size="sm" variant="ghost" onClick={() => decide.mutate({ id: r.enrollmentId, s: 'ACTIVE' })}>Reactivate</Button>}
                        </td>
                      )}
                    </tr>
                  ))}
                  {d.items.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-muted">{status === 'PENDING' ? 'No pending requests.' : 'No students here.'}</td></tr>}
                </tbody>
              </table>
            </TableWrap>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
          </Card>
        )}
      </QueryView>
      <Dialog open={addOpen} onOpenChange={setAddOpen} title="Add students" description="Paste emails, registration numbers or roll numbers — one per line or comma-separated." footer={results ? <Button onClick={() => setAddOpen(false)}>Done</Button> : <><Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button><Button disabled={!ids.trim()} loading={add.isPending} onClick={() => add.mutate(undefined)}>Enroll</Button></>}>
        {results ? (
          <ul className="space-y-1 text-sm">
            {results.map((r) => <li key={r.identifier} className="flex justify-between gap-2"><span>{r.identifier}</span><Badge tone={r.result === 'enrolled' ? 'ok' : r.result === 'already_enrolled' ? 'neutral' : 'bad'}>{r.result.replace(/_/g, ' ')}</Badge></li>)}
          </ul>
        ) : (
          <Field label="Students" htmlFor="ids"><Textarea id="ids" rows={8} value={ids} onChange={(e) => setIds(e.target.value)} placeholder={'student@college.edu\nSIT2024COMP021'} /></Field>
        )}
      </Dialog>
    </>
  );
}
