'use client';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { OfferingContext } from '@/components/course/context';
import { CourseArt } from '@/components/course/course-card';
import { Badge, ErrorState, Skeleton } from '@/components/ui/feedback';
import { OrbitProgress } from '@/components/ui/orbit';
import { Breadcrumbs } from '@/components/ui/page';
import { TabNav, type TabItem } from '@/components/ui/tabs';
import { get } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import type { OfferingDetail } from '@/lib/types';

export default function CourseLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const q = useQuery({ queryKey: ['offering', id], queryFn: () => get<OfferingDetail>(`/offerings/${id}`) });
  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-36 w-full" /><Skeleton className="h-10 w-2/3" /><Skeleton className="h-64 w-full" /></div>;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const o = q.data;
  const a = o.access;
  const base = `/courses/${id}`;
  const staff = a.canManage || a.isOverseer;
  const tabs: TabItem[] = [{ href: base, label: 'Overview', exact: true }];
  if (!o.preview) {
    tabs.push({ href: `${base}/content`, label: 'Content' }, { href: `${base}/assignments`, label: 'Assignments' }, { href: `${base}/quizzes`, label: 'Tests & quizzes' }, { href: `${base}/sessions`, label: 'Lectures & webinars' }, { href: `${base}/announcements`, label: 'Announcements' }, { href: `${base}/discussions`, label: 'Discussions' });
    if (a.isLearner) tabs.push({ href: `${base}/marks`, label: 'My marks' }, { href: `${base}/reviews`, label: 'Review' }, { href: `${base}/certificate`, label: 'Certificate' });
    if (staff || a.isEvaluator) tabs.push({ href: `${base}/students`, label: 'Students', count: a.canAdminister ? o.pendingCount : undefined });
    if (staff) tabs.push({ href: `${base}/gradebook`, label: 'Gradebook' }, { href: `${base}/internal-marks`, label: 'Internal marks' }, { href: `${base}/reports`, label: 'Reports' }, { href: `${base}/reviews`, label: 'Reviews' });
    if (a.canAdminister) tabs.push({ href: `${base}/settings`, label: 'Settings' });
  }
  const portal = me.data?.roles.includes('STUDENT') && a.isLearner ? { label: 'My courses', href: '/student/courses' } : staff ? { label: 'Teaching', href: '/faculty/courses' } : { label: 'Courses', href: '/catalog' };
  return (
    <OfferingContext.Provider value={o}>
      <Breadcrumbs items={[portal, { label: o.title }]} />
      <section className="relative mb-6 overflow-hidden rounded-xl bg-ink text-white">
        <CourseArt seed={o.course.code + o.id} className="absolute inset-0 h-full w-full" banner />
        <div className="relative flex flex-wrap items-center gap-5 p-5 sm:p-6">
          <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-brand-200">
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-semibold text-white">{o.course.code}</span>
              <span>{o.semester.name} · {o.semester.academicYear}</span>
              {o.status !== 'PUBLISHED' && <Badge tone={o.status === 'DRAFT' ? 'warn' : 'neutral'}>{o.status === 'DRAFT' ? 'Draft — not visible to students' : 'Archived'}</Badge>}
              {o.semester.marksLocked && <Badge tone="neutral">Marks locked</Badge>}
            </div>
            <h1 className="mt-2 text-xl font-bold leading-tight sm:text-2xl">{o.title}</h1>
            <p className="mt-1 text-sm text-brand-100/90">
              {o.course.title}
              {o.staff.filter((s) => s.role !== 'EVALUATOR').length > 0 && ` · ${o.staff.filter((s) => s.role !== 'EVALUATOR').map((s) => s.name).join(', ')}`}
            </p>
          </div>
          {a.isLearner && o.progress && (
            <div className="flex items-center gap-3 rounded-xl bg-ink/80 py-2 pl-2 pr-4 backdrop-blur-sm">
              <OrbitProgress value={o.progress.percent} size={72} stroke={6} dark />
              <div className="text-xs text-brand-100">
                <p className="font-semibold text-white">Course progress</p>
                <p>{o.progress.total ? `${o.progress.done} of ${o.progress.total} required` : 'Nothing required yet'}</p>
              </div>
            </div>
          )}
          {staff && <div className="text-right text-xs text-brand-100"><p className="text-2xl font-bold text-white tabular-nums">{o.studentCount}</p><p>students</p></div>}
        </div>
      </section>
      <TabNav items={tabs} label="Course sections" />
      {children}
    </OfferingContext.Provider>
  );
}
