'use client';
import { ENROLLMENT_MODES } from '@eduorbit/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { useOffering } from '@/components/course/context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Badge, Notice } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { ApiError, del, get, patch, post } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useStructure } from '@/lib/hooks';
import type { Scheme } from '@/lib/types';

const MODE_LABEL: Record<string, string> = { OPEN: 'Open — anyone in the college can enroll from the catalog', APPROVAL: 'Approval — students request, you approve', CODE_ONLY: 'Class code only', ADMIN_ONLY: 'Managed by the college office' };

export default function Settings() {
  const o = useOffering();
  const qc = useQueryClient();
  const router = useRouter();
  const confirm = useConfirm();
  const struct = useStructure();
  const schemes = useQuery({ queryKey: ['schemes'], queryFn: () => get<Scheme[]>('/assessment-schemes') });
  const [f, setF] = useState({
    title: o.title, description: o.description ?? '', enrollmentMode: o.enrollmentMode, listedInCatalog: o.listedInCatalog, capacity: o.capacity ?? '', startDate: o.startDate ?? '', endDate: o.endDate ?? '',
    learningOutcomes: o.learningOutcomes.join('\n'), prerequisites: o.prerequisites ?? '', usefulLinks: o.usefulLinks.map((l) => `${l.title} | ${l.url}`).join('\n'),
    certificateEnabled: o.certificateEnabled, certificateMinCompletion: o.certificateMinCompletion, certificateMinPercent: o.certificateMinPercent ?? '', assessmentSchemeId: o.assessmentSchemeId ?? '',
    programId: o.programId ?? '', divisionId: o.divisionId ?? '', batchId: o.batchId ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [codeDays, setCodeDays] = useState(14);
  const [clone, setClone] = useState<{ semesterId: string; title: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['offering', o.id] });
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      await patch(`/offerings/${o.id}`, {
        title: f.title, description: f.description || null, enrollmentMode: f.enrollmentMode, listedInCatalog: f.listedInCatalog, capacity: f.capacity === '' ? null : Number(f.capacity),
        startDate: f.startDate || null, endDate: f.endDate || null, learningOutcomes: f.learningOutcomes.split('\n').map((s) => s.trim()).filter(Boolean), prerequisites: f.prerequisites || null,
        usefulLinks: f.usefulLinks.split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((p) => p.length === 2 && p[1]).map(([title, url]) => ({ title, url })),
        certificateEnabled: f.certificateEnabled, certificateMinCompletion: Number(f.certificateMinCompletion), certificateMinPercent: f.certificateMinPercent === '' ? null : Number(f.certificateMinPercent),
        assessmentSchemeId: f.assessmentSchemeId || null, programId: f.programId || null, divisionId: f.divisionId || null, batchId: f.batchId || null,
      });
      toast.success('Settings saved');
      refresh();
    } catch (e) {
      setErrors((e as ApiError).fieldErrors ?? {});
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {confirm.node}
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <CardHeader title="Course details" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" htmlFor="s-title" className="sm:col-span-2" error={errors.title}><Input id="s-title" value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
            <Field label="Description" htmlFor="s-desc" className="sm:col-span-2"><Textarea id="s-desc" rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
            <Field label="Start date" htmlFor="s-start"><Input id="s-start" type="date" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} /></Field>
            <Field label="End date" htmlFor="s-end" error={errors.endDate}><Input id="s-end" type="date" value={f.endDate} onChange={(e) => set('endDate', e.target.value)} /></Field>
            <Field label="Program" htmlFor="s-prog"><Select id="s-prog" value={f.programId} onChange={(e) => set('programId', e.target.value)}><option value="">Any</option>{struct.data?.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="Division / batch" htmlFor="s-div">
              <Select id="s-div" value={f.batchId ? `b:${f.batchId}` : f.divisionId ? `d:${f.divisionId}` : ''} onChange={(e) => { const [k, v] = e.target.value.split(':'); const b = struct.data?.batches.find((x) => x.id === v); setF((x) => ({ ...x, divisionId: k === 'd' ? v : b?.divisionId ?? '', batchId: k === 'b' ? v : '' })); }}>
                <option value="">All</option>
                {struct.data?.divisions.filter((d) => !f.programId || d.programId === f.programId).map((d) => (
                  <optgroup key={d.id} label={`Year ${d.yearOfStudy} · Division ${d.name}`}>
                    <option value={`d:${d.id}`}>Whole division {d.name}</option>
                    {struct.data?.batches.filter((b) => b.divisionId === d.id).map((b) => <option key={b.id} value={`b:${b.id}`}>Batch {b.name}</option>)}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Learning outcomes" htmlFor="s-lo" hint="One per line" className="sm:col-span-2"><Textarea id="s-lo" rows={3} value={f.learningOutcomes} onChange={(e) => set('learningOutcomes', e.target.value)} /></Field>
            <Field label="Prerequisites" htmlFor="s-pre" className="sm:col-span-2"><Textarea id="s-pre" rows={2} value={f.prerequisites} onChange={(e) => set('prerequisites', e.target.value)} /></Field>
            <Field label="Useful links" htmlFor="s-links" hint="One per line: Title | https://…" className="sm:col-span-2" error={errors.usefulLinks}><Textarea id="s-links" rows={3} value={f.usefulLinks} onChange={(e) => set('usefulLinks', e.target.value)} /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Enrollment" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="How students join" htmlFor="s-mode" className="sm:col-span-2"><Select id="s-mode" value={f.enrollmentMode} onChange={(e) => set('enrollmentMode', e.target.value)}>{ENROLLMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</Select></Field>
            <Field label="Capacity" htmlFor="s-cap" hint="Leave empty for no limit"><Input id="s-cap" type="number" min={1} value={f.capacity} onChange={(e) => set('capacity', e.target.value)} /></Field>
            <div className="flex items-end"><Checkbox label="List in course catalog" checked={f.listedInCatalog} onChange={(e) => set('listedInCatalog', e.target.checked)} /></div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Assessment & certificate" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Internal assessment scheme" htmlFor="s-scheme" className="sm:col-span-2" hint="Defines components and weights used to calculate internal marks." error={errors.assessmentSchemeId}>
              <Select id="s-scheme" value={f.assessmentSchemeId} onChange={(e) => set('assessmentSchemeId', e.target.value)}>
                <option value="">None</option>
                {schemes.data?.map((s) => <option key={s.id} value={s.id}>{s.name} v{s.version} — {s.totalMarks} marks ({s.components.map((c) => `${c.key} ${c.weight}`).join(', ')})</option>)}
              </Select>
            </Field>
            <Checkbox className="sm:col-span-2" label="Offer a certificate" checked={f.certificateEnabled} onChange={(e) => set('certificateEnabled', e.target.checked)} />
            {f.certificateEnabled && (
              <>
                <Field label="Required completion (%)" htmlFor="s-cmin" hint="Share of required activities done"><Input id="s-cmin" type="number" min={1} max={100} value={f.certificateMinCompletion} onChange={(e) => set('certificateMinCompletion', e.target.value)} /></Field>
                <Field label="Minimum score (%)" htmlFor="s-cpct" hint="Optional. Uses published marks only."><Input id="s-cpct" type="number" min={0} max={100} value={f.certificateMinPercent} onChange={(e) => set('certificateMinPercent', e.target.value)} /></Field>
              </>
            )}
          </CardBody>
        </Card>
        <div className="flex justify-end"><Button onClick={save} loading={busy}>Save settings</Button></div>
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Visibility" />
          <CardBody className="space-y-3 text-sm">
            <p>Status: <Badge tone={o.status === 'PUBLISHED' ? 'ok' : o.status === 'DRAFT' ? 'warn' : 'neutral'}>{o.status.toLowerCase()}</Badge></p>
            {o.status === 'DRAFT' && <Button className="w-full justify-center" onClick={async () => (await confirm.ask({ title: 'Publish this course?', body: 'Students can join and see published content.', confirm: 'Publish' })) && act(() => post(`/offerings/${o.id}/publish`), 'Course published')}>Publish course</Button>}
            {o.status === 'PUBLISHED' && <Button variant="secondary" className="w-full justify-center" onClick={async () => (await confirm.ask({ title: 'Archive this course?', body: 'It becomes read-only for students. Marks and history are kept.', confirm: 'Archive', danger: true })) && act(() => post(`/offerings/${o.id}/archive`), 'Course archived')}>Archive course</Button>}
            {o.status === 'ARCHIVED' && <Button variant="secondary" className="w-full justify-center" onClick={() => act(() => post(`/offerings/${o.id}/publish`), 'Course restored')}>Restore course</Button>}
            <Button variant="ghost" className="w-full justify-center" onClick={() => setClone({ semesterId: '', title: o.title })}><Copy className="h-4 w-4" aria-hidden />Copy to another semester</Button>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Class code" description="Students enter this on their My courses page." />
          <CardBody className="space-y-3">
            {o.joinCode ? (
              <>
                <p className="rounded-lg bg-ink px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.3em] text-white">{o.joinCode}</p>
                <p className={`text-xs ${o.joinCodeExpiresAt && new Date(o.joinCodeExpiresAt) < new Date() ? 'font-semibold text-bad-600' : 'text-muted'}`}>{o.joinCodeExpiresAt ? `${new Date(o.joinCodeExpiresAt) < new Date() ? 'Expired' : 'Expires'} ${fmtDateTime(o.joinCodeExpiresAt)}` : 'No expiry'}</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(o.joinCode!).then(() => toast.success('Copied'))}><Copy className="h-3.5 w-3.5" aria-hidden />Copy</Button>
                  <Button size="sm" variant="ghost" onClick={async () => (await confirm.ask({ title: 'Revoke class code?', body: 'Nobody new can join with it. Enrolled students are not affected.', confirm: 'Revoke', danger: true })) && act(() => del(`/offerings/${o.id}/join-code`), 'Class code revoked')}><Trash2 className="h-3.5 w-3.5" aria-hidden />Revoke</Button>
                </div>
              </>
            ) : <p className="text-sm text-muted">No active class code.</p>}
            <div className="flex items-end gap-2 border-t border-line pt-3">
              <Field label="Valid for (days)" htmlFor="code-days" className="flex-1"><Input id="code-days" type="number" min={1} max={365} value={codeDays} onChange={(e) => setCodeDays(Number(e.target.value))} /></Field>
              <Button variant="secondary" onClick={() => act(() => post(`/offerings/${o.id}/join-code`, { expiresInDays: codeDays }), 'New class code generated')}><KeyRound className="h-4 w-4" aria-hidden />{o.joinCode ? 'Regenerate' : 'Generate'}</Button>
            </div>
          </CardBody>
        </Card>
        <StaffCard />
      </div>
      <Dialog open={!!clone} onOpenChange={(v) => !v && setClone(null)} title="Copy to another semester" description="Copies units, materials and assignments (as drafts). Dates shift by the gap between semester start dates. Students and marks are not copied." footer={<><Button variant="secondary" onClick={() => setClone(null)}>Cancel</Button><Button disabled={!clone?.semesterId} onClick={async () => { try { const r = await post<{ id: string }>(`/offerings/${o.id}/clone`, clone); toast.success('Course copied as a draft'); router.push(`/courses/${r.id}/settings`); } catch (e) { toast.error((e as Error).message); } }}>Copy course</Button></>}>
        {clone && (
          <div className="space-y-4">
            <Field label="Semester" htmlFor="cl-sem"><Select id="cl-sem" value={clone.semesterId} onChange={(e) => setClone({ ...clone, semesterId: e.target.value })}><option value="">Choose…</option>{struct.data?.semesters.filter((s) => s.id !== o.semesterId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label="Title" htmlFor="cl-title"><Input id="cl-title" value={clone.title} onChange={(e) => setClone({ ...clone, title: e.target.value })} /></Field>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function StaffCard() {
  const o = useOffering();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<'INSTRUCTOR' | 'EVALUATOR' | 'OWNER'>('INSTRUCTOR');
  const people = useQuery({ queryKey: ['staff-lookup', search], queryFn: () => get<{ id: string; name: string; email: string; employeeId: string | null }[]>('/users/lookup/staff', { q: search }), enabled: search.length >= 2 });
  const refresh = () => qc.invalidateQueries({ queryKey: ['offering', o.id] });
  const add = async (userId: string) => {
    try {
      await post(`/offerings/${o.id}/staff`, { userId, role });
      toast.success('Added to course staff');
      setSearch('');
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Card>
      {confirm.node}
      <CardHeader title="Teaching team" description="Owners manage settings; instructors manage content and grading; evaluators mark only what is assigned to them." />
      <ul className="divide-y divide-line">
        {o.staff.map((s) => (
          <li key={s.id} className="flex items-center gap-2 px-5 py-2.5 text-sm">
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.name}</span><span className="text-xs text-muted">{s.role.toLowerCase()}</span></span>
            <Button size="icon" variant="ghost" aria-label={`Remove ${s.name}`} onClick={async () => (await confirm.ask({ title: `Remove ${s.name} as ${s.role.toLowerCase()}?`, confirm: 'Remove', danger: true })) && del(`/offerings/${o.id}/staff/${s.id}`).then(() => { toast.success('Removed'); refresh(); }, (e) => toast.error(e.message))}><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
      <CardBody className="space-y-2 border-t border-line">
        <div className="flex gap-2">
          <Input aria-label="Search faculty" placeholder="Search faculty by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select aria-label="Role" className="w-36" value={role} onChange={(e) => setRole(e.target.value as typeof role)}><option value="INSTRUCTOR">Instructor</option><option value="EVALUATOR">Evaluator</option><option value="OWNER">Co-owner</option></Select>
        </div>
        {search.length >= 2 && (
          <ul className="max-h-48 overflow-y-auto rounded-lg border border-line">
            {people.data?.length ? people.data.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span>{p.name}<span className="block text-xs text-muted">{p.email}</span></span><Button size="sm" variant="secondary" onClick={() => add(p.id)}><Plus className="h-3.5 w-3.5" aria-hidden />Add</Button></li>
            )) : <li className="px-3 py-2 text-sm text-muted">{people.isLoading ? 'Searching…' : 'No faculty found'}</li>}
          </ul>
        )}
        <Notice tone="neutral">External examiners need an Evaluator account from the college administrator first.</Notice>
      </CardBody>
    </Card>
  );
}
