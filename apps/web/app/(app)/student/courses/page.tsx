'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { joinCourseSchema } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CourseCard } from '@/components/course/course-card';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, QueryView } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Segmented } from '@/components/ui/tabs';
import { get, post } from '@/lib/api';
import { applyFieldErrors, useAction } from '@/lib/hooks';
import type { Offering, Page } from '@/lib/types';

export default function MyCourses() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'active' | 'pending' | 'completed' | 'all'>('active');
  const list = useQuery({ queryKey: ['offerings', 'learning'], queryFn: () => get<Page<Offering>>('/offerings', { scope: 'learning', pageSize: 100 }) });
  const items = (list.data?.items ?? []).filter((o) => {
    if (q && !`${o.title} ${o.course.code} ${o.course.title}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === 'active') return o.enrollmentStatus === 'ACTIVE' && o.status === 'PUBLISHED';
    if (filter === 'pending') return o.enrollmentStatus === 'PENDING';
    if (filter === 'completed') return o.enrollmentStatus === 'COMPLETED' || o.status === 'ARCHIVED';
    return true;
  });
  return (
    <>
      <PageHeader title="My courses" description="Courses you’re enrolled in this term and before." actions={<ButtonLink href="/catalog" variant="secondary">Browse catalog</ButtonLink>} />
      <JoinCourse />
      <div className="mb-4 mt-6 flex flex-wrap items-center gap-3">
        <Segmented label="Filter courses" value={filter} onChange={setFilter} options={[{ value: 'active', label: 'Active' }, { value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }, { value: 'all', label: 'All' }]} />
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input aria-label="Search my courses" placeholder="Search my courses" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
      </div>
      <QueryView q={list}>
        {() =>
          items.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((o) => (
                <CourseCard key={o.id} o={o} href={`/courses/${o.id}`} showProgress={o.enrollmentStatus !== 'PENDING'} />
              ))}
            </div>
          ) : (
            <Card><EmptyState icon={BookOpen} title={q ? 'No courses match your search' : 'No courses here'}>{filter === 'active' ? 'Join a course with the class code your teacher shared.' : undefined}</EmptyState></Card>
          )
        }
      </QueryView>
    </>
  );
}

function JoinCourse() {
  const router = useRouter();
  const form = useForm<z.infer<typeof joinCourseSchema>>({ resolver: zodResolver(joinCourseSchema) });
  const join = useAction((code: string) => post<{ offeringId: string; status: string; alreadyEnrolled: boolean }>('/enrollments/join', { code }), {
    invalidate: [['offerings'], ['dashboard']],
    success: (r) => (r.alreadyEnrolled ? 'You are already enrolled in this course' : 'Joined the course'),
    onSuccess: (r) => router.push(`/courses/${r.offeringId}`),
    silentError: true,
  });
  return (
    <Card className="p-5">
      <form
        onSubmit={form.handleSubmit((v) => join.mutate(v.code, { onError: (e) => { if (!applyFieldErrors(e, form.setError)) form.setError('code', { message: (e as Error).message }); } }))}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        noValidate
      >
        <div className="flex-1">
          <label htmlFor="code" className="text-sm font-semibold">Join a course</label>
          <p className="text-xs text-muted">Enter the 8-character class code from your teacher.</p>
          <Input id="code" className="mt-2 font-mono uppercase tracking-widest sm:max-w-xs" placeholder="e.g. DAALAB26" maxLength={10} autoComplete="off" invalid={!!form.formState.errors.code} {...form.register('code')} />
          {form.formState.errors.code && <p role="alert" className="mt-1 text-xs font-medium text-bad-600">{form.formState.errors.code.message}</p>}
        </div>
        <Button type="submit" loading={join.isPending}>Join course</Button>
      </form>
    </Card>
  );
}
