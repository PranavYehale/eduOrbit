'use client';
import { PERMISSIONS, ROLE_KEYS, ROLE_LABELS, type RoleKey } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Plus, Search, Upload, UserCog } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Notice, QueryView } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Pagination, TableWrap } from '@/components/ui/table';
import { ApiError, get, patch, post } from '@/lib/api';
import { relative } from '@/lib/format';
import { can, useAction, useMe, useStructure } from '@/lib/hooks';
import type { Page } from '@/lib/types';

interface U { id: string; email: string; firstName: string; lastName: string; name: string; phone: string | null; status: string; registrationNo: string | null; rollNo: string | null; employeeId: string | null; departmentId: string | null; programId: string | null; divisionId: string | null; batchId: string | null; currentSemesterNo: number | null; lastLoginAt: string | null; roles: RoleKey[]; department: string | null; program: string | null; division: string | null }
type Draft = Partial<U> & { roles: RoleKey[] };

export default function Users() {
  const me = useMe();
  const manage = can(me.data, PERMISSIONS.USERS_MANAGE);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [importing, setImporting] = useState(false);
  const list = useQuery({ queryKey: ['users', q, role, status, page], queryFn: () => get<Page<U>>('/users', { q, role, status, page, pageSize: 25 }) });
  const reset = useAction((id: string) => post(`/users/${id}/send-reset`), { success: 'Password reset email queued' });
  return (
    <>
      <PageHeader title="Users" description="Students, faculty, evaluators and administrators in your college." actions={manage && <><Button variant="secondary" onClick={() => setImporting(true)}><Upload className="h-4 w-4" aria-hidden />Import CSV</Button><Button onClick={() => setEdit({ roles: ['STUDENT'] })}><Plus className="h-4 w-4" aria-hidden />Add user</Button></>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_200px_160px]">
        <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><Input aria-label="Search users" placeholder="Name, email, registration no., employee ID" className="pl-9" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        <Select aria-label="Role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="">All roles</option>{ROLE_KEYS.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select>
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="PENDING">Pending</option></Select>
      </div>
      <QueryView q={list}>
        {(d) => (
          <Card>
            <TableWrap caption="Users">
              <table className="table-base">
                <thead><tr><th>Name</th><th>Roles</th><th>ID</th><th>Department / program</th><th>Status</th><th>Last sign-in</th>{manage && <th />}</tr></thead>
                <tbody>
                  {d.items.map((u) => (
                    <tr key={u.id}>
                      <td className="min-w-[200px]"><span className="font-medium">{u.name}</span><span className="block text-xs text-muted">{u.email}</span></td>
                      <td>{u.roles.map((r) => <Badge key={r} tone={r === 'STUDENT' ? 'neutral' : r.includes('ADMIN') ? 'violet' : 'brand'} className="mr-1">{ROLE_LABELS[r]}</Badge>)}</td>
                      <td className="text-xs">{u.registrationNo ?? u.employeeId ?? '—'}{u.rollNo && <span className="block text-muted">Roll {u.rollNo}</span>}</td>
                      <td className="text-xs">{u.department ?? '—'}{u.program && ` · ${u.program}`}{u.division && ` · Div ${u.division}`}</td>
                      <td><Badge tone={u.status === 'ACTIVE' ? 'ok' : u.status === 'INACTIVE' ? 'bad' : 'warn'}>{u.status.toLowerCase()}</Badge></td>
                      <td className="whitespace-nowrap text-xs text-muted">{u.lastLoginAt ? relative(u.lastLoginAt) : 'Never'}</td>
                      {manage && <td className="whitespace-nowrap text-right"><Button size="sm" variant="ghost" onClick={() => setEdit(u)}><UserCog className="h-4 w-4" aria-hidden />Edit</Button><Button size="sm" variant="ghost" onClick={() => reset.mutate(u.id)} aria-label={`Send password reset to ${u.name}`}><KeyRound className="h-4 w-4" /></Button></td>}
                    </tr>
                  ))}
                  {d.items.length === 0 && <tr><td colSpan={7} className="py-10 text-center text-muted">No users match.</td></tr>}
                </tbody>
              </table>
            </TableWrap>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
          </Card>
        )}
      </QueryView>
      {edit && <UserDialog initial={edit} onClose={() => setEdit(null)} superAdmin={!!me.data?.roles.includes('SUPER_ADMIN')} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}

function UserDialog({ initial, onClose, superAdmin }: { initial: Draft; onClose: () => void; superAdmin: boolean }) {
  const struct = useStructure();
  const [u, setU] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setU((x) => ({ ...x, [k]: v }));
  const save = useAction(async () => {
    const body = { email: u.email, firstName: u.firstName, lastName: u.lastName, roles: u.roles, phone: u.phone || null, registrationNo: u.registrationNo || null, rollNo: u.rollNo || null, employeeId: u.employeeId || null, departmentId: u.departmentId || null, programId: u.programId || null, divisionId: u.divisionId || null, batchId: u.batchId || null, currentSemesterNo: u.currentSemesterNo || null, ...(u.id ? { status: u.status } : {}) };
    try { return u.id ? await patch(`/users/${u.id}`, body) : await post('/users', body); } catch (e) { setErrors((e as ApiError).fieldErrors ?? {}); throw e; }
  }, { success: u.id ? 'User updated' : 'User created — they will receive an email to set a password', invalidate: [['users']], onSuccess: onClose });
  const student = u.roles.includes('STUDENT');
  return (
    <Dialog open wide onOpenChange={(v) => !v && onClose()} title={u.id ? `Edit ${u.firstName} ${u.lastName}` : 'Add user'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate(undefined)}>{u.id ? 'Save changes' : 'Create user'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" htmlFor="u-fn" error={errors.firstName}><Input id="u-fn" value={u.firstName ?? ''} onChange={(e) => set('firstName', e.target.value)} /></Field>
        <Field label="Last name" htmlFor="u-ln" error={errors.lastName}><Input id="u-ln" value={u.lastName ?? ''} onChange={(e) => set('lastName', e.target.value)} /></Field>
        <Field label="Email" htmlFor="u-em" error={errors.email}><Input id="u-em" type="email" value={u.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Phone" htmlFor="u-ph"><Input id="u-ph" value={u.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">Roles</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">{ROLE_KEYS.filter((r) => r !== 'SUPER_ADMIN' || superAdmin).map((r) => <Checkbox key={r} label={ROLE_LABELS[r]} checked={u.roles.includes(r)} onChange={(e) => set('roles', e.target.checked ? [...u.roles, r] : u.roles.filter((x) => x !== r))} />)}</div>
          {errors.roles && <p role="alert" className="mt-1 text-xs text-bad-600">{errors.roles}</p>}
        </fieldset>
        <Field label="Department" htmlFor="u-dep"><Select id="u-dep" value={u.departmentId ?? ''} onChange={(e) => set('departmentId', e.target.value || null)}><option value="">None</option>{struct.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        {student ? (
          <>
            <Field label="Program" htmlFor="u-prog" error={errors.programId}><Select id="u-prog" value={u.programId ?? ''} onChange={(e) => setU({ ...u, programId: e.target.value || null, divisionId: null, batchId: null })}><option value="">None</option>{struct.data?.programs.filter((p) => !u.departmentId || p.departmentId === u.departmentId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="Division" htmlFor="u-div" error={errors.divisionId}><Select id="u-div" value={u.divisionId ?? ''} onChange={(e) => setU({ ...u, divisionId: e.target.value || null, batchId: null })}><option value="">None</option>{struct.data?.divisions.filter((d) => d.programId === u.programId).map((d) => <option key={d.id} value={d.id}>Year {d.yearOfStudy} · {d.name}</option>)}</Select></Field>
            <Field label="Batch" htmlFor="u-bat"><Select id="u-bat" value={u.batchId ?? ''} onChange={(e) => set('batchId', e.target.value || null)}><option value="">None</option>{struct.data?.batches.filter((b) => b.divisionId === u.divisionId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            <Field label="Registration number" htmlFor="u-reg" error={errors.registrationNo}><Input id="u-reg" value={u.registrationNo ?? ''} onChange={(e) => set('registrationNo', e.target.value)} /></Field>
            <Field label="Roll number" htmlFor="u-roll"><Input id="u-roll" value={u.rollNo ?? ''} onChange={(e) => set('rollNo', e.target.value)} /></Field>
            <Field label="Current semester" htmlFor="u-sem"><Input id="u-sem" type="number" min={1} max={12} value={u.currentSemesterNo ?? ''} onChange={(e) => set('currentSemesterNo', e.target.value ? Number(e.target.value) : null)} /></Field>
          </>
        ) : (
          <Field label="Employee ID" htmlFor="u-emp" error={errors.employeeId}><Input id="u-emp" value={u.employeeId ?? ''} onChange={(e) => set('employeeId', e.target.value)} /></Field>
        )}
        {u.id && <Field label="Account status" htmlFor="u-st" hint="Deactivating signs the user out everywhere. Their records are kept."><Select id="u-st" value={u.status} onChange={(e) => set('status', e.target.value)}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="PENDING">Pending</option></Select></Field>}
      </div>
    </Dialog>
  );
}

interface ImportRes { dryRun: boolean; total: number; valid: number; invalid: number; rows: { row: number; email: string; ok: boolean; errors: string[] }[] }
const TEMPLATE = 'email,firstName,lastName,role,registrationNo,rollNo,employeeId,phone,departmentCode,programCode,yearOfStudy,division,batch,semester\nstudent.one@college.edu,Asha,Patil,STUDENT,SIT2025COMP001,1,,,COMP,BE-COMP,3,A,A1,5\n';
function ImportDialog({ onClose }: { onClose: () => void }) {
  const [csv, setCsv] = useState('');
  const [res, setRes] = useState<ImportRes | null>(null);
  const run = useAction((dryRun: boolean) => post<ImportRes>('/users/import', { csv, dryRun }), { invalidate: [['users']], onSuccess: (r) => setRes(r) });
  return (
    <Dialog open wide onOpenChange={(v) => !v && onClose()} title="Import users from CSV" description="Check the file first. Nothing is created until every row is valid." footer={<><Button variant="secondary" onClick={onClose}>Close</Button><Button variant="secondary" disabled={!csv} loading={run.isPending && run.variables} onClick={() => run.mutate(true)}>Check file</Button><Button disabled={!res || !res.dryRun || res.invalid > 0} loading={run.isPending && !run.variables} onClick={() => run.mutate(false)}>Import {res?.valid ?? ''} users</Button></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <input type="file" accept=".csv,text/csv" aria-label="Choose CSV file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setCsv(await f.text()); setRes(null); } }} className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700" />
          <a className="text-sm font-medium text-brand-600 hover:underline" download="eduorbit-users-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`}>Download template</a>
        </div>
        <Textarea aria-label="CSV content" rows={6} className="font-mono text-xs" value={csv} onChange={(e) => { setCsv(e.target.value); setRes(null); }} placeholder={TEMPLATE} />
        {res && (res.dryRun ? <Notice tone={res.invalid ? 'bad' : 'ok'} title={`${res.valid} of ${res.total} rows valid`}>{res.invalid ? 'Fix the rows below and check again.' : 'Ready to import. New users get an email to set their password.'}</Notice> : <Notice tone="ok" title={`Imported ${res.valid} users`} />)}
        {res && res.rows.some((r) => !r.ok) && (
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">{res.rows.filter((r) => !r.ok).map((r) => <li key={r.row}><span className="font-semibold">Row {r.row}</span> {r.email}: <span className="text-bad-600">{r.errors.join('; ')}</span></li>)}</ul>
        )}
      </div>
    </Dialog>
  );
}
