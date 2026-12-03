'use client';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Badge, QueryView } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Segmented } from '@/components/ui/tabs';
import { Pagination, TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { useStructure } from '@/lib/hooks';
import type { Offering, Page } from '@/lib/types';

interface Def { id: string; code: string; title: string; department: string; credits: number; courseType: string; patternVersion: string | null; offeringCount: number }

export default function AdminCourses() {
  const struct = useStructure();
  const [tab, setTab] = useState<'offerings' | 'subjects'>('offerings');
  const [q, setQ] = useState('');
  const [semesterId, setSem] = useState('');
  const [departmentId, setDept] = useState('');
  const [page, setPage] = useState(1);
  const offerings = useQuery({ queryKey: ['offerings', 'all', q, semesterId, departmentId, page], enabled: tab === 'offerings', queryFn: () => get<Page<Offering & { instructors: { name: string; role: string }[] }>>('/offerings', { scope: 'all', q, semesterId, departmentId, page, pageSize: 25 }) });
  const defs = useQuery({ queryKey: ['course-defs', q, departmentId, page], enabled: tab === 'subjects', queryFn: () => get<Page<Def>>('/courses', { q, departmentId, page, pageSize: 25 }) });
  return (
    <>
      <PageHeader title="All courses" description="Every course offering in the college, and the subject list they are created from." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label="View" value={tab} onChange={(v) => { setTab(v); setPage(1); }} options={[{ value: 'offerings', label: 'Course offerings' }, { value: 'subjects', label: 'Subjects (syllabus)' }]} />
        <div className="relative ml-auto w-full sm:w-64"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><Input aria-label="Search" placeholder="Search title or code" className="pl-9" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        {tab === 'offerings' && <Select aria-label="Semester" className="w-52" value={semesterId} onChange={(e) => { setSem(e.target.value); setPage(1); }}><option value="">All semesters</option>{struct.data?.semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
        <Select aria-label="Department" className="w-48" value={departmentId} onChange={(e) => { setDept(e.target.value); setPage(1); }}><option value="">All departments</option>{struct.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
      </div>
      {tab === 'offerings' ? (
        <QueryView q={offerings}>
          {(d) => (
            <Card>
              <TableWrap caption="Course offerings"><table className="table-base"><thead><tr><th>Course</th><th>Dept</th><th>Semester</th><th>Teaching team</th><th className="text-right">Students</th><th>Status</th></tr></thead>
                <tbody>{d.items.map((o) => <tr key={o.id}><td className="min-w-[220px]"><Link href={`/courses/${o.id}`} className="font-medium hover:text-brand-600">{o.title}</Link><span className="block text-xs text-muted">{o.course.code} · {o.course.title}</span></td><td>{o.course.departmentCode}</td><td className="text-muted">{o.semester.name}</td><td className="text-xs">{o.instructors?.map((i) => i.name).join(', ')}</td><td className="text-right tabular-nums">{o.studentCount}</td><td><Badge tone={o.status === 'PUBLISHED' ? 'ok' : o.status === 'DRAFT' ? 'warn' : 'neutral'}>{o.status.toLowerCase()}</Badge></td></tr>)}</tbody>
              </table></TableWrap>
              <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
            </Card>
          )}
        </QueryView>
      ) : (
        <QueryView q={defs}>
          {(d) => (
            <Card>
              <TableWrap caption="Subjects"><table className="table-base"><thead><tr><th>Code</th><th>Subject</th><th>Dept</th><th>Type</th><th className="text-right">Credits</th><th>Pattern</th><th className="text-right">Offerings</th></tr></thead>
                <tbody>{d.items.map((c) => <tr key={c.id}><td className="font-mono">{c.code}</td><td className="font-medium">{c.title}</td><td>{c.department}</td><td className="capitalize">{c.courseType.toLowerCase()}</td><td className="text-right tabular-nums">{c.credits}</td><td className="text-muted">{c.patternVersion ?? '—'}</td><td className="text-right tabular-nums">{c.offeringCount}</td></tr>)}</tbody>
              </table></TableWrap>
              <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
            </Card>
          )}
        </QueryView>
      )}
    </>
  );
}
