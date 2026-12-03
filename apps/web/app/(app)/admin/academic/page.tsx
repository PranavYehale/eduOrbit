'use client';
import { PERMISSIONS } from '@eduorbit/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Lock, Plus, Unlock } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Badge, QueryView } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Segmented } from '@/components/ui/tabs';
import { TableWrap } from '@/components/ui/table';
import { ApiError, patch, post } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { can, useMe, useStructure } from '@/lib/hooks';

type Kind = 'department' | 'program' | 'year' | 'semester' | 'division' | 'batch';
type Form = { kind: Kind; id?: string; values: Record<string, string | number | boolean> };
const ENDPOINT: Record<Kind, string> = { department: '/academic/departments', program: '/academic/programs', year: '/academic/academic-years', semester: '/academic/semesters', division: '/academic/divisions', batch: '/academic/batches' };

export default function Academic() {
  const me = useMe();
  const struct = useStructure();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [tab, setTab] = useState<'org' | 'calendar' | 'classes'>('org');
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = async () => {
    if (!form) return;
    try {
      const v = { ...form.values };
      if (form.id) await patch(`${ENDPOINT[form.kind]}/${form.id}`, v);
      else await post(ENDPOINT[form.kind], v);
      toast.success('Saved');
      setForm(null);
      qc.invalidateQueries({ queryKey: ['structure'] });
    } catch (e) { setErrors((e as ApiError).fieldErrors ?? {}); toast.error((e as Error).message); }
  };
  const lock = async (id: string, locked: boolean) => {
    if (!(await confirm.ask({ title: locked ? 'Lock internal marks for this semester?' : 'Unlock internal marks?', body: locked ? 'Nobody can change, finalise or publish marks for courses in this semester until it is unlocked. The action is recorded in the audit log.' : 'Faculty will be able to change marks again. The action is recorded in the audit log.', confirm: locked ? 'Lock marks' : 'Unlock', danger: !locked }))) return;
    await post(`/academic/semesters/${id}/marks-lock`, { locked }).then(() => { toast.success(locked ? 'Marks locked' : 'Marks unlocked'); qc.invalidateQueries({ queryKey: ['structure'] }); }, (e) => toast.error(e.message));
  };
  const open = (kind: Kind, values: Record<string, string | number | boolean>, id?: string) => { setErrors({}); setForm({ kind, values, id }); };
  const setV = (k: string, v: string | number | boolean) => form && setForm({ ...form, values: { ...form.values, [k]: v } });
  const canLock = can(me.data, PERMISSIONS.MARKS_LOCK);

  return (
    <>
      {confirm.node}
      <PageHeader title="Academic structure" description="Departments, programs, academic calendar, divisions and batches used across the college." />
      <div className="mb-4"><Segmented label="Section" value={tab} onChange={setTab} options={[{ value: 'org', label: 'Departments & programs' }, { value: 'calendar', label: 'Years & semesters' }, { value: 'classes', label: 'Divisions & batches' }]} /></div>
      <QueryView q={struct}>
        {(s) => (
          <div className="space-y-6">
            {tab === 'org' && (
              <>
                <Card>
                  <CardHeader title="Departments" actions={<Button size="sm" onClick={() => open('department', { name: '', code: '' })}><Plus className="h-4 w-4" aria-hidden />Add</Button>} />
                  <TableWrap><table className="table-base"><thead><tr><th>Code</th><th>Name</th><th>Programs</th><th /></tr></thead><tbody>{s.departments.map((d) => <tr key={d.id}><td className="font-mono">{d.code}</td><td className="font-medium">{d.name}</td><td>{s.programs.filter((p) => p.departmentId === d.id).length}</td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => open('department', { name: d.name, code: d.code }, d.id)}>Edit</Button></td></tr>)}</tbody></table></TableWrap>
                </Card>
                <Card>
                  <CardHeader title="Programs" actions={<Button size="sm" onClick={() => open('program', { departmentId: s.departments[0]?.id ?? '', name: '', code: '', durationYears: 4 })}><Plus className="h-4 w-4" aria-hidden />Add</Button>} />
                  <TableWrap><table className="table-base"><thead><tr><th>Code</th><th>Program</th><th>Department</th><th>Duration</th><th /></tr></thead><tbody>{s.programs.map((p) => <tr key={p.id}><td className="font-mono">{p.code}</td><td className="font-medium">{p.name}</td><td>{s.departments.find((d) => d.id === p.departmentId)?.code}</td><td>{p.durationYears} years</td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => open('program', { departmentId: p.departmentId, name: p.name, code: p.code, durationYears: p.durationYears }, p.id)}>Edit</Button></td></tr>)}</tbody></table></TableWrap>
                </Card>
              </>
            )}
            {tab === 'calendar' && (
              <>
                <Card>
                  <CardHeader title="Academic years" actions={<Button size="sm" onClick={() => open('year', { label: '', startDate: '', endDate: '', isCurrent: false })}><Plus className="h-4 w-4" aria-hidden />Add</Button>} />
                  <TableWrap><table className="table-base"><thead><tr><th>Year</th><th>From</th><th>To</th><th /><th /></tr></thead><tbody>{s.academicYears.map((y) => <tr key={y.id}><td className="font-medium">{y.label}</td><td>{fmtDate(y.startDate)}</td><td>{fmtDate(y.endDate)}</td><td>{y.isCurrent && <Badge tone="ok">Current</Badge>}</td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => open('year', { label: y.label, startDate: y.startDate, endDate: y.endDate, isCurrent: y.isCurrent }, y.id)}>Edit</Button></td></tr>)}</tbody></table></TableWrap>
                </Card>
                <Card>
                  <CardHeader title="Semesters" description="Locking a semester freezes internal marks for every course in it." actions={<Button size="sm" onClick={() => open('semester', { academicYearId: s.academicYears[0]?.id ?? '', number: 1, name: '', startDate: '', endDate: '', isCurrent: false })}><Plus className="h-4 w-4" aria-hidden />Add</Button>} />
                  <TableWrap><table className="table-base"><thead><tr><th>Semester</th><th>Year</th><th>Dates</th><th>Status</th><th /></tr></thead><tbody>{s.semesters.map((m) => <tr key={m.id}><td className="font-medium">{m.name}</td><td>{s.academicYears.find((y) => y.id === m.academicYearId)?.label}</td><td className="whitespace-nowrap text-muted">{fmtDate(m.startDate)} – {fmtDate(m.endDate)}</td><td>{m.isCurrent && <Badge tone="ok" className="mr-1">Current</Badge>}{m.marksLockedAt && <Badge icon={Lock}>Locked {fmtDateTime(m.marksLockedAt)}</Badge>}</td><td className="whitespace-nowrap text-right">{canLock && <Button size="sm" variant="ghost" onClick={() => lock(m.id, !m.marksLockedAt)}>{m.marksLockedAt ? <><Unlock className="h-4 w-4" aria-hidden />Unlock</> : <><Lock className="h-4 w-4" aria-hidden />Lock marks</>}</Button>}<Button size="sm" variant="ghost" onClick={() => open('semester', { academicYearId: m.academicYearId, number: m.number, name: m.name, startDate: m.startDate, endDate: m.endDate, isCurrent: m.isCurrent }, m.id)}>Edit</Button></td></tr>)}</tbody></table></TableWrap>
                </Card>
              </>
            )}
            {tab === 'classes' && (
              <Card>
                <CardHeader title="Divisions & batches" actions={<><Button size="sm" variant="secondary" onClick={() => open('batch', { divisionId: s.divisions[0]?.id ?? '', name: '' })}><Plus className="h-4 w-4" aria-hidden />Batch</Button><Button size="sm" onClick={() => open('division', { programId: s.programs[0]?.id ?? '', name: '', yearOfStudy: 1 })}><Plus className="h-4 w-4" aria-hidden />Division</Button></>} />
                <TableWrap><table className="table-base"><thead><tr><th>Program</th><th>Year</th><th>Division</th><th>Batches</th></tr></thead><tbody>{s.divisions.map((d) => <tr key={d.id}><td>{s.programs.find((p) => p.id === d.programId)?.code}</td><td>{d.yearOfStudy}</td><td className="font-medium">{d.name}</td><td>{s.batches.filter((b) => b.divisionId === d.id).map((b) => <Badge key={b.id} className="mr-1">{b.name}</Badge>)}</td></tr>)}</tbody></table></TableWrap>
              </Card>
            )}
            <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)} title={`${form?.id ? 'Edit' : 'Add'} ${form?.kind === 'year' ? 'academic year' : form?.kind}`} footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
              {form && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {form.kind === 'program' && <Field label="Department" htmlFor="f-dep" className="sm:col-span-2"><Select id="f-dep" value={String(form.values.departmentId)} onChange={(e) => setV('departmentId', e.target.value)}>{s.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>}
                  {form.kind === 'semester' && <Field label="Academic year" htmlFor="f-yr" className="sm:col-span-2"><Select id="f-yr" value={String(form.values.academicYearId)} onChange={(e) => setV('academicYearId', e.target.value)}>{s.academicYears.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</Select></Field>}
                  {form.kind === 'division' && <Field label="Program" htmlFor="f-pr" className="sm:col-span-2"><Select id="f-pr" value={String(form.values.programId)} onChange={(e) => setV('programId', e.target.value)}>{s.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
                  {form.kind === 'batch' && <Field label="Division" htmlFor="f-dv" className="sm:col-span-2"><Select id="f-dv" value={String(form.values.divisionId)} onChange={(e) => setV('divisionId', e.target.value)}>{s.divisions.map((d) => <option key={d.id} value={d.id}>{s.programs.find((p) => p.id === d.programId)?.code} · Year {d.yearOfStudy} · {d.name}</option>)}</Select></Field>}
                  {'label' in form.values && <Field label="Label" htmlFor="f-label" hint="e.g. 2026-27" error={errors.label}><Input id="f-label" value={String(form.values.label)} onChange={(e) => setV('label', e.target.value)} /></Field>}
                  {'name' in form.values && <Field label="Name" htmlFor="f-name" error={errors.name}><Input id="f-name" value={String(form.values.name)} onChange={(e) => setV('name', e.target.value)} /></Field>}
                  {'code' in form.values && <Field label="Code" htmlFor="f-code" error={errors.code}><Input id="f-code" value={String(form.values.code)} onChange={(e) => setV('code', e.target.value)} /></Field>}
                  {'number' in form.values && <Field label="Semester number" htmlFor="f-num"><Input id="f-num" type="number" min={1} max={12} value={Number(form.values.number)} onChange={(e) => setV('number', Number(e.target.value))} /></Field>}
                  {'durationYears' in form.values && <Field label="Duration (years)" htmlFor="f-dur"><Input id="f-dur" type="number" min={1} max={6} value={Number(form.values.durationYears)} onChange={(e) => setV('durationYears', Number(e.target.value))} /></Field>}
                  {'yearOfStudy' in form.values && <Field label="Year of study" htmlFor="f-yos"><Input id="f-yos" type="number" min={1} max={6} value={Number(form.values.yearOfStudy)} onChange={(e) => setV('yearOfStudy', Number(e.target.value))} /></Field>}
                  {'startDate' in form.values && <Field label="Start date" htmlFor="f-sd"><Input id="f-sd" type="date" value={String(form.values.startDate)} onChange={(e) => setV('startDate', e.target.value)} /></Field>}
                  {'endDate' in form.values && <Field label="End date" htmlFor="f-ed" error={errors.endDate}><Input id="f-ed" type="date" value={String(form.values.endDate)} onChange={(e) => setV('endDate', e.target.value)} /></Field>}
                  {'isCurrent' in form.values && <Checkbox className="sm:col-span-2" label="Mark as current" checked={Boolean(form.values.isCurrent)} onChange={(e) => setV('isCurrent', e.target.checked)} />}
                </div>
              )}
            </Dialog>
          </div>
        )}
      </QueryView>
    </>
  );
}
