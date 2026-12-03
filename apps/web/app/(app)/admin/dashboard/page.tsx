'use client';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, ClipboardCheck, GraduationCap, Scale, Send, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge, QueryView } from '@/components/ui/feedback';
import { Select } from '@/components/ui/form';
import { PageHeader, Stat } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { can, useMe, useStructure } from '@/lib/hooks';

interface D {
  semesterId: string | null;
  cards: { students: number; faculty: number; active: number; draft: number; enrollments: number; incomplete: number; published_assignments: number; awaiting_evaluation: number; awaiting_moderation: number; ready_to_publish: number; missing: number };
  departments: { id: string; code: string; name: string; offerings: number; avg_percent: number | null; submission_rate: number | null }[];
  offerings: { id: string; title: string; code: string; status: string; dept: string; students: number; assignments: number; pending: number; has_scheme: boolean; has_units: boolean; owner: string | null }[];
}

/** Horizontal single-series bars for department metrics (values 0–100). */
function HBar({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="flex items-center gap-2" title={`${label}: ${value ?? '—'}%`}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-line" aria-hidden><div className="h-full rounded-r-[4px] bg-brand-600" style={{ width: `${value ?? 0}%` }} /></div>
      <span className="w-12 text-right text-xs tabular-nums">{value == null ? '—' : `${value}%`}</span>
    </div>
  );
}

export default function AdminDashboard() {
  const me = useMe();
  const struct = useStructure();
  const [semesterId, setSem] = useState('');
  const [departmentId, setDept] = useState('');
  const q = useQuery({ queryKey: ['dashboard', 'admin', semesterId, departmentId], queryFn: () => get<D>('/dashboard/admin', { semesterId, departmentId }) });
  const institution = can(me.data, 'reports.institution');
  return (
    <>
      <PageHeader
        title={institution ? 'College overview' : 'Department overview'}
        description="All figures come from live records and respect your access."
        actions={
          <>
            <Select aria-label="Semester" className="w-56" value={semesterId} onChange={(e) => setSem(e.target.value)}><option value="">Current semester</option>{struct.data?.semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            {institution && <Select aria-label="Department" className="w-48" value={departmentId} onChange={(e) => setDept(e.target.value)}><option value="">All departments</option>{struct.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}
          </>
        }
      />
      <QueryView q={q}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Active students" value={d.cards.students} icon={GraduationCap} />
              <Stat label="Faculty" value={d.cards.faculty} icon={Users} />
              <Stat label="Published courses" value={d.cards.active} icon={BookOpen} sub={`${d.cards.draft} draft · ${d.cards.enrollments} enrollments`} />
              <Stat label="Published assignments" value={d.cards.published_assignments} icon={ClipboardCheck} />
              <Stat label="Awaiting evaluation" value={d.cards.awaiting_evaluation} icon={ClipboardCheck} />
              <Stat label="Awaiting moderation" value={d.cards.awaiting_moderation} icon={Scale} />
              <Stat label="Ready to publish" value={d.cards.ready_to_publish} icon={Send} sub="Evaluated, not yet visible to students" />
              <Stat label="Missing submissions" value={d.cards.missing} icon={AlertTriangle} sub="Past due, not submitted" />
            </div>
            <Card>
              <CardHeader title="Departments" description="Average of published marks (% of maximum) and submission rate for past-due assignments" />
              <TableWrap caption="Department performance">
                <table className="table-base">
                  <thead><tr><th>Department</th><th className="text-right">Courses</th><th className="w-1/3">Average score</th><th className="w-1/3">Submission rate</th></tr></thead>
                  <tbody>{d.departments.map((x) => <tr key={x.id}><td><span className="font-medium">{x.name}</span> <span className="text-xs text-muted">{x.code}</span></td><td className="text-right tabular-nums">{x.offerings}</td><td><HBar value={x.avg_percent} label="Average score" /></td><td><HBar value={x.submission_rate} label="Submission rate" /></td></tr>)}</tbody>
                </table>
              </TableWrap>
            </Card>
            <Card>
              <CardHeader title="Courses this semester" description={d.cards.incomplete ? `${d.cards.incomplete} published course(s) have incomplete setup` : 'Setup checks: owner, assessment scheme and content units'} />
              <TableWrap caption="Courses">
                <table className="table-base">
                  <thead><tr><th>Course</th><th>Dept</th><th>Owner</th><th className="text-right">Students</th><th className="text-right">Assignments</th><th className="text-right">Pending evaluation</th><th>Setup</th></tr></thead>
                  <tbody>
                    {d.offerings.map((o) => {
                      const issues = [!o.owner && 'No owner', !o.has_scheme && 'No scheme', !o.has_units && 'No content'].filter(Boolean) as string[];
                      return (
                        <tr key={o.id}>
                          <td className="min-w-[200px]"><Link href={`/courses/${o.id}`} className="font-medium hover:text-brand-600">{o.title}</Link><span className="block text-xs text-muted">{o.code}{o.status === 'DRAFT' ? ' · Draft' : ''}</span></td>
                          <td>{o.dept}</td><td className="text-muted">{o.owner ?? '—'}</td>
                          <td className="text-right tabular-nums">{o.students}</td><td className="text-right tabular-nums">{o.assignments}</td><td className="text-right tabular-nums">{o.pending}</td>
                          <td>{issues.length ? issues.map((i) => <Badge key={i} tone="warn" className="mr-1">{i}</Badge>) : <Badge tone="ok">Complete</Badge>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableWrap>
              {d.offerings.length === 0 && <CardBody className="text-sm text-muted">No courses for this filter.</CardBody>}
            </Card>
          </div>
        )}
      </QueryView>
    </>
  );
}
