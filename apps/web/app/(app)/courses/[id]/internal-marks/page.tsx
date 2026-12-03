'use client';
import { useQuery } from '@tanstack/react-query';
import { CheckCheck, Download, Lock, PencilLine } from 'lucide-react';
import { useState } from 'react';
import { useOffering } from '@/components/course/context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Badge, Notice, QueryView } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { TableWrap } from '@/components/ui/table';
import { downloadFrom, get, post } from '@/lib/api';
import { fmtDateTime, marks } from '@/lib/format';
import { useAction } from '@/lib/hooks';

interface Comp { componentId: string; key: string; name: string; weight: number; aggregation: string; itemCount: number; contribution: number; fraction: number; explanation: string }
interface IM {
  scheme: { id: string; name: string; version: number; totalMarks: number; passingPercent: number | null; roundTo: number; components: { id: string; key: string; name: string; weight: number; aggregation: string; bestN: number | null }[] };
  items: { id: string; title: string; source: string; componentId: string | null; maximum: number }[];
  unmappedItems: { id: string; title: string; source: string }[];
  locked: boolean; finalizedAt: string | null; approvedAt: string | null;
  rows: { student: { id: string; name: string; rollNo: string | null; registrationNo: string | null }; computed: { components: Comp[]; total: number; totalUnrounded: number; percent: number; passed: boolean | null }; snapshot: { total: number; finalizedAt: string; approvedAt: string | null } | null }[];
  access: { canFinalize: boolean; canApprove: boolean; canEnter: boolean };
}
const AGG: Record<string, string> = { AVERAGE: 'average of items', BEST_N: 'best N items', SUM: 'total obtained ÷ total maximum' };

export default function InternalMarks() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['internal-marks', o.id], queryFn: () => get<IM>(`/offerings/${o.id}/internal-marks`), enabled: !!o.assessmentSchemeId });
  const confirm = useConfirm();
  const [entry, setEntry] = useState(false);
  const [detail, setDetail] = useState<IM['rows'][number] | null>(null);
  const finalize = useAction(() => post<{ finalized: number }>(`/offerings/${o.id}/internal-marks/finalize`), { success: (r) => `Finalised internal marks for ${r.finalized} students`, invalidate: [['internal-marks', o.id]] });
  const approve = useAction(() => post(`/offerings/${o.id}/internal-marks/approve`), { success: 'Internal marks approved', invalidate: [['internal-marks', o.id]] });
  if (!o.assessmentSchemeId) return <Notice tone="warn" title="No assessment scheme">The course owner can choose one in Settings → Assessment & certificate.</Notice>;
  return (
    <QueryView q={q}>
      {(d) => (
        <div className="space-y-6">
          {confirm.node}
          <Card>
            <CardHeader
              title={`${d.scheme.name} · v${d.scheme.version}`}
              description={`Total ${d.scheme.totalMarks} marks${d.scheme.passingPercent != null ? ` · pass at ${d.scheme.passingPercent}%` : ''} · rounded to ${d.scheme.roundTo} decimal place${d.scheme.roundTo === 1 ? '' : 's'}`}
              actions={
                <>
                  {d.locked && <Badge icon={Lock}>Semester locked</Badge>}
                  {d.finalizedAt ? <Badge tone="ok">Finalised {fmtDateTime(d.finalizedAt)}</Badge> : <Badge tone="warn">Provisional</Badge>}
                  {d.approvedAt && <Badge tone="ok" icon={CheckCheck}>HOD approved</Badge>}
                </>
              }
            />
            <CardBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {d.scheme.components.map((c) => (
                  <div key={c.id} className="rounded-lg border border-line p-3 text-sm">
                    <p className="font-semibold">{c.name} <span className="font-normal text-muted">({c.key})</span></p>
                    <p className="text-muted">{c.weight} marks · {AGG[c.aggregation]}{c.bestN ? ` (N = ${c.bestN})` : ''}</p>
                    <p className="mt-1 text-xs text-muted">{d.items.filter((i) => i.componentId === c.id).length} item(s): {d.items.filter((i) => i.componentId === c.id).map((i) => i.title).join(', ') || 'none yet'}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted">Each component = (aggregated obtained ÷ maximum) × weight. Only published marks are used; missing work counts as zero (except it is simply excluded by “best N”).</p>
              {d.unmappedItems.length > 0 && <Notice tone="warn" title="Not counted">{d.unmappedItems.map((i) => i.title).join(', ')} {d.unmappedItems.length === 1 ? 'is' : 'are'} not linked to a component. Edit the assignment to include it.</Notice>}
              <div className="flex flex-wrap gap-2">
                {d.access.canEnter && !d.locked && <Button variant="secondary" onClick={() => setEntry(true)}><PencilLine className="h-4 w-4" aria-hidden />Enter manual marks</Button>}
                <Button variant="secondary" onClick={() => downloadFrom(`/offerings/${o.id}/internal-marks/export?format=xlsx`)}><Download className="h-4 w-4" aria-hidden />Excel</Button>
                <Button variant="secondary" onClick={() => downloadFrom(`/offerings/${o.id}/internal-marks/export?format=csv`)}><Download className="h-4 w-4" aria-hidden />CSV</Button>
                {d.access.canFinalize && !d.locked && <Button loading={finalize.isPending} onClick={async () => (await confirm.ask({ title: d.finalizedAt ? 'Re-finalise internal marks?' : 'Finalise internal marks?', body: 'Takes a snapshot of the current calculation for every student. Students then see these as final. Approval (if any) is reset.', confirm: 'Finalise' })) && finalize.mutate(undefined)}>Finalise</Button>}
                {d.access.canApprove && d.finalizedAt && !d.locked && <Button variant="secondary" loading={approve.isPending} onClick={() => approve.mutate(undefined)}><CheckCheck className="h-4 w-4" aria-hidden />Approve as HOD</Button>}
              </div>
            </CardBody>
          </Card>
          <Card>
            <TableWrap caption="Internal marks">
              <table className="table-base">
                <thead>
                  <tr><th>Roll</th><th>Student</th>{d.scheme.components.map((c) => <th key={c.id} className="text-right">{c.key}<span className="block font-normal">/{c.weight}</span></th>)}<th className="text-right">Total<span className="block font-normal">/{d.scheme.totalMarks}</span></th><th className="text-right">%</th><th>Final</th></tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.student.id} className="cursor-pointer" onClick={() => setDetail(r)}>
                      <td className="tabular-nums text-muted">{r.student.rollNo ?? '—'}</td>
                      <td className="font-medium"><button className="text-left hover:text-brand-600">{r.student.name}</button></td>
                      {d.scheme.components.map((c) => <td key={c.id} className="text-right tabular-nums">{marks(Math.round((r.computed.components.find((x) => x.componentId === c.id)?.contribution ?? 0) * 100) / 100)}</td>)}
                      <td className="text-right font-bold tabular-nums">{marks(r.computed.total)}</td>
                      <td className={`text-right tabular-nums ${r.computed.passed === false ? 'font-semibold text-bad-600' : ''}`}>{r.computed.percent}%{r.computed.passed === false && <span className="sr-only"> below passing</span>}</td>
                      <td>{r.snapshot ? <span className="tabular-nums">{marks(r.snapshot.total)}{r.snapshot.total !== r.computed.total && <Badge tone="warn" className="ml-1">changed</Badge>}</span> : <span className="text-xs text-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Card>
          <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)} title={detail?.student.name ?? ''} description="How this student’s internal marks were calculated">
            {detail && (
              <div className="space-y-2 text-sm">
                {detail.computed.components.map((c) => <div key={c.componentId} className="rounded-lg bg-canvas px-3 py-2"><p className="font-medium">{c.name}: {marks(Math.round(c.contribution * 100) / 100)} / {c.weight}</p><p className="text-xs text-muted">{c.explanation}</p></div>)}
                <p className="pt-2 font-semibold">Total {marks(Math.round(detail.computed.totalUnrounded * 100) / 100)} → rounded {marks(detail.computed.total)}</p>
              </div>
            )}
          </Dialog>
          {entry && <ManualEntry d={d} onClose={() => setEntry(false)} />}
        </div>
      )}
    </QueryView>
  );
}

function ManualEntry({ d, onClose }: { d: IM; onClose: () => void }) {
  const o = useOffering();
  const [componentId, setComponentId] = useState(d.scheme.components[0]?.id ?? '');
  const [title, setTitle] = useState('Unit Test 1');
  const [maximum, setMaximum] = useState(30);
  const existing = useQuery({ queryKey: ['mark-entries', o.id], queryFn: () => get<{ componentId: string; studentId: string; itemTitle: string; obtained: number | null; maximum: number; status: string }[]>(`/offerings/${o.id}/mark-entries`) });
  const [vals, setVals] = useState<Record<string, string>>({});
  const prefill = (cid: string, t: string) => {
    const e = existing.data?.filter((x) => x.componentId === cid && x.itemTitle === t) ?? [];
    setVals(Object.fromEntries(e.map((x) => [x.studentId, x.obtained == null ? '' : String(x.obtained)])));
    if (e[0]) setMaximum(e[0].maximum);
  };
  const titles = [...new Set(existing.data?.filter((x) => x.componentId === componentId).map((x) => x.itemTitle) ?? [])];
  const published = existing.data?.some((x) => x.componentId === componentId && x.itemTitle === title && x.status === 'PUBLISHED');
  const save = useAction(() => post(`/offerings/${o.id}/mark-entries`, { componentId, title, maximum, entries: d.rows.map((r) => ({ studentId: r.student.id, obtained: vals[r.student.id] === '' || vals[r.student.id] == null ? null : Number(vals[r.student.id]) })) }), { success: 'Marks saved (not yet visible to students)', invalidate: [['mark-entries', o.id], ['internal-marks', o.id], ['gradebook', o.id]] });
  const publish = useAction(() => post(`/offerings/${o.id}/mark-entries/publish`, { componentId, title }), { success: 'Marks published to students', invalidate: [['mark-entries', o.id], ['internal-marks', o.id], ['gradebook', o.id]], onSuccess: onClose });
  const over = d.rows.filter((r) => Number(vals[r.student.id]) > maximum).length;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} wide title="Enter manual marks" description="For assessments conducted outside EduOrbit, such as written unit tests or vivas." footer={<><Button variant="secondary" onClick={onClose}>Close</Button><Button variant="secondary" disabled={!!over || !title} loading={save.isPending} onClick={() => save.mutate(undefined)}>Save draft</Button><Button disabled={!!over || !title} loading={publish.isPending} onClick={async () => { await save.mutateAsync(undefined); publish.mutate(undefined); }}>Save & publish</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Component" htmlFor="me-comp"><Select id="me-comp" value={componentId} onChange={(e) => { setComponentId(e.target.value); prefill(e.target.value, title); }}>{d.scheme.components.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Assessment title" htmlFor="me-title" hint={titles.length ? `Existing: ${titles.join(', ')}` : undefined}><Input id="me-title" list="me-titles" value={title} onChange={(e) => { setTitle(e.target.value); prefill(componentId, e.target.value); }} /><datalist id="me-titles">{titles.map((t) => <option key={t} value={t} />)}</datalist></Field>
          <Field label="Out of" htmlFor="me-max"><Input id="me-max" type="number" min={1} value={maximum} onChange={(e) => setMaximum(Number(e.target.value))} /></Field>
        </div>
        {published && <Notice tone="info">These marks are already published. Saving updates what students see.</Notice>}
        {over > 0 && <Notice tone="bad">{over} mark(s) exceed the maximum of {maximum}.</Notice>}
        <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-line">
          <table className="table-base">
            <thead className="sticky top-0 bg-white"><tr><th>Roll</th><th>Student</th><th className="w-32 text-right">Marks</th></tr></thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.student.id}>
                  <td className="tabular-nums text-muted">{r.student.rollNo}</td>
                  <td>{r.student.name}</td>
                  <td className="text-right"><Input aria-label={`Marks for ${r.student.name}`} type="number" min={0} max={maximum} step="0.5" className="h-8 w-24 text-right" invalid={Number(vals[r.student.id]) > maximum} placeholder="Absent" value={vals[r.student.id] ?? ''} onChange={(e) => setVals((v) => ({ ...v, [r.student.id]: e.target.value }))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted">Leave blank for absent — it counts as zero in the calculation.</p>
      </div>
    </Dialog>
  );
}
