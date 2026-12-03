'use client';
import { AGGREGATIONS, assessmentSchemeSchema, COMPONENT_CATEGORIES, COURSE_TYPES, PERMISSIONS } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Notice, QueryView } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { ApiError, get, patch, post } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { can, useAction, useMe } from '@/lib/hooks';
import type { Scheme } from '@/lib/types';

interface C { key: string; name: string; category: string; weight: number; aggregation: string; bestN: number | null }
interface Draft { name: string; description: string; patternLabel: string; courseType: string; totalMarks: number; passingPercent: number | ''; roundTo: number; components: C[] }
const AGG: Record<string, string> = { AVERAGE: 'Average of items', BEST_N: 'Best N items', SUM: 'Total ÷ total maximum' };

export default function Schemes() {
  const me = useMe();
  const manage = can(me.data, PERMISSIONS.ASSESSMENT_SCHEMES_MANAGE);
  const [all, setAll] = useState(false);
  const q = useQuery({ queryKey: ['schemes', all ? 'all' : 'active'], queryFn: () => get<Scheme[]>('/assessment-schemes', { all }) });
  const [d, setD] = useState<Draft | null>(null);
  const toggle = useAction(({ id, isActive }: { id: string; isActive: boolean }) => patch(`/assessment-schemes/${id}/active`, { isActive }), { success: 'Updated', invalidate: [['schemes']] });
  return (
    <>
      <PageHeader title="Assessment schemes" description="Configurable internal-assessment rules. Schemes are versioned: editing creates a new version, and courses keep the version they were assessed with." actions={manage && <Button onClick={() => setD({ name: '', description: '', patternLabel: '', courseType: '', totalMarks: 30, passingPercent: 40, roundTo: 0, components: [{ key: 'ASG', name: 'Assignments', category: 'ASSIGNMENT', weight: 10, aggregation: 'AVERAGE', bestN: null }, { key: 'UT', name: 'Unit tests', category: 'UNIT_TEST', weight: 20, aggregation: 'BEST_N', bestN: 2 }] })}><Plus className="h-4 w-4" aria-hidden />New scheme</Button>} />
      <Notice tone="info" className="mb-4">EduOrbit does not assume one universal SPPU rule. Configure each scheme from your program’s current syllabus and university circulars, and review it with your examination cell.</Notice>
      <Checkbox className="mb-4" label="Show inactive and older versions" checked={all} onChange={(e) => setAll(e.target.checked)} />
      <QueryView q={q}>
        {(rows) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {rows.map((s) => {
              const sum = s.components.reduce((a, c) => a + c.weight, 0);
              return (
                <Card key={s.id}>
                  <CardHeader title={<>{s.name} <span className="text-sm font-normal text-muted">v{s.version}</span></>} description={s.description ?? undefined} actions={<>{!s.isActive && <Badge>Inactive</Badge>}<Badge tone="brand">{s.totalMarks} marks</Badge></>} />
                  <CardBody className="space-y-3">
                    <div className="flex h-3 overflow-hidden rounded-full" aria-hidden>{s.components.map((c, i) => <div key={c.id} className={['bg-brand-600', 'bg-violet-500', 'bg-amber-500', 'bg-ok-600', 'bg-info-600'][i % 5]} style={{ width: `${(c.weight / sum) * 100}%`, marginRight: 2 }} />)}</div>
                    <ul className="space-y-1 text-sm">{s.components.map((c, i) => <li key={c.id} className="flex justify-between gap-2"><span><span className={`mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle ${['bg-brand-600', 'bg-violet-500', 'bg-amber-500', 'bg-ok-600', 'bg-info-600'][i % 5]}`} aria-hidden />{c.name} <span className="text-muted">({c.key}) · {AGG[c.aggregation]}{c.bestN ? `, N=${c.bestN}` : ''}</span></span><span className="tabular-nums font-semibold">{c.weight}</span></li>)}</ul>
                    <p className="text-xs text-muted">{[s.patternLabel, s.courseType && `${s.courseType.toLowerCase()} courses`, s.passingPercent != null && `pass ≥ ${s.passingPercent}%`, `used by ${s.usedBy} course${s.usedBy === 1 ? '' : 's'}`, `created ${fmtDate(s.createdAt)}`].filter(Boolean).join(' · ')}</p>
                    {manage && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setD({ name: s.name, description: s.description ?? '', patternLabel: s.patternLabel ?? '', courseType: s.courseType ?? '', totalMarks: s.totalMarks, passingPercent: s.passingPercent ?? '', roundTo: s.roundTo, components: s.components.map((c) => ({ key: c.key, name: c.name, category: c.category, weight: c.weight, aggregation: c.aggregation, bestN: c.bestN })) })}><Copy className="h-4 w-4" aria-hidden />New version</Button>
                        <Button size="sm" variant="ghost" onClick={() => toggle.mutate({ id: s.id, isActive: !s.isActive })}>{s.isActive ? 'Deactivate' : 'Activate'}</Button>
                      </div>
                    )}
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </QueryView>
      {d && <SchemeDialog initial={d} onClose={() => setD(null)} />}
    </>
  );
}

function SchemeDialog({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const [d, setD] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useAction(async () => {
    const body = { ...d, courseType: d.courseType || null, passingPercent: d.passingPercent === '' ? null : d.passingPercent };
    const c = assessmentSchemeSchema.safeParse(body);
    if (!c.success) { const fe: Record<string, string> = {}; for (const i of c.error.issues) fe[i.path.join('.')] ??= i.message; setErrors(fe); throw new Error('Please correct the highlighted fields'); }
    try { return await post<Scheme>('/assessment-schemes', body); } catch (e) { setErrors((e as ApiError).fieldErrors ?? {}); throw e; }
  }, { success: (s) => `Saved ${s.name} v${s.version}`, invalidate: [['schemes']], onSuccess: onClose });
  const sum = d.components.reduce((a, c) => a + (Number(c.weight) || 0), 0);
  const upd = (i: number, patch: Partial<C>) => setD({ ...d, components: d.components.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  return (
    <Dialog open wide onOpenChange={(v) => !v && onClose()} title={initial.name ? `New version of ${initial.name}` : 'New assessment scheme'} description="Saving under an existing name creates the next version and deactivates the older one. Courses already using an older version keep it." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate(undefined)}>Save scheme</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="sc-n" error={errors.name}><Input id="sc-n" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
          <Field label="Pattern / syllabus" htmlFor="sc-p" hint="e.g. 2019 Pattern"><Input id="sc-p" value={d.patternLabel} onChange={(e) => setD({ ...d, patternLabel: e.target.value })} /></Field>
          <Field label="Description" htmlFor="sc-d" className="sm:col-span-2"><Textarea id="sc-d" rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
          <Field label="Course type" htmlFor="sc-ct"><Select id="sc-ct" value={d.courseType} onChange={(e) => setD({ ...d, courseType: e.target.value })}><option value="">Any</option>{COURSE_TYPES.map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}</Select></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Total" htmlFor="sc-t" error={errors.totalMarks}><Input id="sc-t" type="number" min={1} value={d.totalMarks} onChange={(e) => setD({ ...d, totalMarks: Number(e.target.value) })} /></Field>
            <Field label="Pass %" htmlFor="sc-pp"><Input id="sc-pp" type="number" min={0} max={100} value={d.passingPercent} onChange={(e) => setD({ ...d, passingPercent: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
            <Field label="Decimals" htmlFor="sc-r"><Select id="sc-r" value={d.roundTo} onChange={(e) => setD({ ...d, roundTo: Number(e.target.value) })}><option value={0}>0</option><option value={1}>1</option><option value={2}>2</option></Select></Field>
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold">Components</p><p className={`text-sm tabular-nums ${sum !== d.totalMarks ? 'font-semibold text-bad-600' : 'text-muted'}`}>Weights: {sum} / {d.totalMarks}</p></div>
          <div className="space-y-2">
            {d.components.map((c, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-line p-2 sm:grid-cols-[80px_1fr_130px_80px_150px_70px_auto]">
                <Input aria-label="Key" placeholder="KEY" value={c.key} onChange={(e) => upd(i, { key: e.target.value.toUpperCase() })} invalid={!!errors[`components.${i}.key`]} />
                <Input aria-label="Component name" placeholder="Name" value={c.name} onChange={(e) => upd(i, { name: e.target.value })} />
                <Select aria-label="Category" value={c.category} onChange={(e) => upd(i, { category: e.target.value })}>{COMPONENT_CATEGORIES.map((x) => <option key={x} value={x}>{x.replace('_', ' ').toLowerCase()}</option>)}</Select>
                <Input aria-label="Weight" type="number" min={0.5} step="0.5" value={c.weight} onChange={(e) => upd(i, { weight: Number(e.target.value) })} />
                <Select aria-label="Aggregation" value={c.aggregation} onChange={(e) => upd(i, { aggregation: e.target.value, bestN: e.target.value === 'BEST_N' ? c.bestN ?? 1 : null })}>{AGGREGATIONS.map((a) => <option key={a} value={a}>{AGG[a]}</option>)}</Select>
                <Input aria-label="N" type="number" min={1} disabled={c.aggregation !== 'BEST_N'} value={c.bestN ?? ''} onChange={(e) => upd(i, { bestN: Number(e.target.value) })} />
                <Button size="icon" variant="ghost" aria-label="Remove component" onClick={() => setD({ ...d, components: d.components.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-bad-600" /></Button>
              </div>
            ))}
          </div>
          {errors.components && <p role="alert" className="mt-2 text-sm text-bad-600">{errors.components}</p>}
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => setD({ ...d, components: [...d.components, { key: '', name: '', category: 'OTHER', weight: 5, aggregation: 'AVERAGE', bestN: null }] })}><Plus className="h-4 w-4" aria-hidden />Add component</Button>
        </div>
        <p className="text-xs text-muted">Each student’s component score = (aggregated obtained ÷ maximum) × weight. Total = sum of components, rounded as selected.</p>
      </div>
    </Dialog>
  );
}
