'use client';
import { useQuery } from '@tanstack/react-query';
import { Library, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { CourseCard } from '@/components/course/course-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, EmptyState, QueryView } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Pagination } from '@/components/ui/table';
import { del, get, post } from '@/lib/api';
import { hasRole, useAction, useMe, useStructure } from '@/lib/hooks';
import type { Offering, Page } from '@/lib/types';

export default function Catalog() {
  const me = useMe();
  const struct = useStructure();
  const [q, setQ] = useState('');
  const [departmentId, setDept] = useState('');
  const [semesterNumber, setSem] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['catalog', q, departmentId, semesterNumber, page], queryFn: () => get<Page<Offering>>('/offerings/catalog', { q, departmentId, semesterNumber, page, pageSize: 12 }) });
  const enroll = useAction((id: string) => post<{ status: string }>(`/offerings/${id}/enroll-request`), { invalidate: [['catalog'], ['offerings']], success: (r) => (r.status === 'PENDING' ? 'Request sent to the course owner' : 'Enrolled') });
  const cancel = useAction((id: string) => del(`/offerings/${id}/enroll-request`), { invalidate: [['catalog'], ['offerings']], success: 'Request cancelled' });
  const isStudent = hasRole(me.data, 'STUDENT');
  const modeLabel: Record<string, string> = { OPEN: 'Open enrollment', APPROVAL: 'Approval required', CODE_ONLY: 'Class code', ADMIN_ONLY: 'College-managed' };
  return (
    <>
      <PageHeader title="Course catalog" description="Courses open to students across your college. Some need approval from the course owner." />
      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_200px_160px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input aria-label="Search catalog" placeholder="Search by title or code" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="pl-9" />
        </div>
        <Select aria-label="Department" value={departmentId} onChange={(e) => { setDept(e.target.value); setPage(1); }}>
          <option value="">All departments</option>
          {struct.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
        <Select aria-label="Semester" value={semesterNumber} onChange={(e) => { setSem(e.target.value); setPage(1); }}>
          <option value="">Any semester</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Semester {n}</option>)}
        </Select>
      </div>
      <QueryView q={list}>
        {(d) =>
          d.items.length ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {d.items.map((o) => (
                  <CourseCard
                    key={o.id}
                    o={o}
                    href={`/courses/${o.id}`}
                    footer={
                      <div className="mt-2 flex w-full flex-wrap items-center justify-between gap-2">
                        <Badge tone="brand">{modeLabel[o.enrollmentMode]}</Badge>
                        {!isStudent ? null : o.enrollmentStatus === 'ACTIVE' || o.enrollmentStatus === 'COMPLETED' ? (
                          <Link href={`/courses/${o.id}`} className="text-sm font-semibold text-brand-600 hover:underline">Open course</Link>
                        ) : o.enrollmentStatus === 'PENDING' ? (
                          <Button size="sm" variant="secondary" loading={cancel.isPending && cancel.variables === o.id} onClick={() => cancel.mutate(o.id)}>Cancel request</Button>
                        ) : o.isFull ? (
                          <Badge tone="bad">Full</Badge>
                        ) : o.enrollmentMode === 'OPEN' || o.enrollmentMode === 'APPROVAL' ? (
                          <Button size="sm" loading={enroll.isPending && enroll.variables === o.id} onClick={() => enroll.mutate(o.id)}>{o.enrollmentMode === 'OPEN' ? 'Enroll' : 'Request to join'}</Button>
                        ) : (
                          <span className="text-xs text-muted">Ask for a class code</span>
                        )}
                      </div>
                    }
                  />
                ))}
              </div>
              <Card className="mt-4"><Pagination page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} /></Card>
            </>
          ) : (
            <Card><EmptyState icon={Library} title="No catalog courses found">Try a different search or department.</EmptyState></Card>
          )
        }
      </QueryView>
    </>
  );
}
