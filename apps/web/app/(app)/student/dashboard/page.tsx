'use client';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarClock, ClipboardList, GraduationCap, Megaphone, Video } from 'lucide-react';
import Link from 'next/link';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge, EmptyState, QueryView, SubmissionBadge } from '@/components/ui/feedback';
import { OrbitProgress } from '@/components/ui/orbit';
import { PageHeader, Stat } from '@/components/ui/page';
import { get } from '@/lib/api';
import { fmtDateTime, marks, relative } from '@/lib/format';
import { useMe } from '@/lib/hooks';
import type { Progress } from '@/lib/types';

interface Dash {
  semester: { name: string; label: string } | null;
  cards: { activeCourses: number; pendingAssignments: number; upcomingAssessments: number; completedActivities: number; totalActivities: number; publishedResults: number; averagePercent: number | null };
  courses: { id: string; title: string; code: string; progress: Progress }[];
  deadlines: { id: string; title: string; dueAt: string; offeringTitle: string; status: string; overdue: boolean; maxMarks: number }[];
  quizzes: { id: string; title: string; startAt: string; endAt: string; offeringTitle: string }[];
  recentResults: { assignmentId: string; title: string; offeringTitle: string; finalMarks: number; maxMarks: number; percent: number; publishedAt: string }[];
  announcements: { id: string; title: string; body: string; offeringTitle: string | null; publishedAt: string; isPinned: boolean }[];
  sessions: { id: string; title: string; type: string; startAt: string; offeringTitle: string; offeringId: string; meetingUrl: string | null }[];
  recentMaterials: { id: string; title: string; kind: string; offeringId: string; offeringTitle: string; createdAt: string }[];
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function StudentDashboard() {
  const me = useMe();
  const q = useQuery({ queryKey: ['dashboard', 'student'], queryFn: () => get<Dash>('/dashboard/student') });
  return (
    <>
      <PageHeader title={`${greeting()}, ${me.data?.firstName ?? ''}`} description={q.data?.semester ? `${q.data.semester.name} · Academic year ${q.data.semester.label}` : undefined} />
      <QueryView q={q}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Active courses" value={d.cards.activeCourses} icon={BookOpen} />
              <Stat label="Assignments to submit" value={d.cards.pendingAssignments} icon={ClipboardList} sub={d.deadlines.some((x) => x.overdue) ? 'Some are overdue' : undefined} />
              <Stat label="Upcoming quizzes" value={d.cards.upcomingAssessments} icon={CalendarClock} sub="Next 14 days" />
              <Stat label="Average score" value={d.cards.averagePercent == null ? '—' : `${d.cards.averagePercent}%`} icon={GraduationCap} sub={`${d.cards.publishedResults} published result${d.cards.publishedResults === 1 ? '' : 's'}`} />
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <Card>
                  <CardHeader title="Due soon" description="Assignments you haven’t submitted yet" />
                  {d.deadlines.length ? (
                    <ul className="divide-y divide-line">
                      {d.deadlines.map((a) => (
                        <li key={a.id}>
                          <Link href={`/assignments/${a.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-canvas">
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium">{a.title}</p>
                              <p className="truncate text-xs text-muted">{a.offeringTitle} · {a.maxMarks} marks</p>
                            </div>
                            <SubmissionBadge status={a.status} />
                            <span className={a.overdue ? 'text-sm font-semibold text-bad-600' : 'text-sm text-muted'} title={fmtDateTime(a.dueAt)}>
                              {a.overdue ? `Overdue · ${relative(a.dueAt)}` : `Due ${relative(a.dueAt)}`}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState icon={ClipboardList} title="Nothing due right now">New assignments from your courses will appear here.</EmptyState>
                  )}
                </Card>
                <Card>
                  <CardHeader title="Your courses" description="Completion counts required activities only" actions={<Link href="/student/courses" className="text-sm font-medium text-brand-600 hover:underline">All courses</Link>} />
                  {d.courses.length ? (
                    <ul className="grid sm:grid-cols-2">
                      {d.courses.map((c) => (
                        <li key={c.id} className="border-b border-line sm:odd:border-r">
                          <Link href={`/courses/${c.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-canvas">
                            <OrbitProgress value={c.progress?.percent ?? null} />
                            <div className="min-w-0">
                              <p className="truncate font-medium">{c.title}</p>
                              <p className="text-xs text-muted">{c.code} · {c.progress?.total ? `${c.progress.done} of ${c.progress.total} activities` : 'No required activities yet'}</p>
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState icon={BookOpen} title="You’re not enrolled in any course yet" action={<Link href="/student/courses" className="text-sm font-semibold text-brand-600 hover:underline">Join with a class code</Link>}>
                      Ask your teacher for a class code, or browse the catalog.
                    </EmptyState>
                  )}
                </Card>
              </div>
              <div className="space-y-6">
                <Card>
                  <CardHeader title="Coming up" />
                  {d.sessions.length || d.quizzes.length ? (
                    <ul className="divide-y divide-line">
                      {d.quizzes.map((x) => (
                        <li key={x.id} className="px-5 py-3">
                          <Link href={`/quizzes/${x.id}`} className="font-medium hover:text-brand-600">{x.title}</Link>
                          <p className="text-xs text-muted">Quiz · {x.offeringTitle}</p>
                          <p className="text-xs text-muted">Opens {fmtDateTime(x.startAt)}</p>
                        </li>
                      ))}
                      {d.sessions.map((s) => (
                        <li key={s.id} className="flex gap-3 px-5 py-3">
                          <Video className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" aria-hidden />
                          <div className="min-w-0">
                            <Link href={`/courses/${s.offeringId}/sessions`} className="font-medium hover:text-brand-600">{s.title}</Link>
                            <p className="text-xs text-muted">{s.offeringTitle}</p>
                            <p className="text-xs text-muted">{fmtDateTime(s.startAt)}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-5 py-6 text-sm text-muted">No sessions or quizzes scheduled.</p>
                  )}
                </Card>
                <Card>
                  <CardHeader title="Recent results" actions={<Link href="/student/results" className="text-sm font-medium text-brand-600 hover:underline">All</Link>} />
                  {d.recentResults.length ? (
                    <ul className="divide-y divide-line">
                      {d.recentResults.map((r) => (
                        <li key={r.assignmentId}>
                          <Link href={`/assignments/${r.assignmentId}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-canvas">
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">{r.title}</span>
                              <span className="block truncate text-xs text-muted">{r.offeringTitle}</span>
                            </span>
                            <span className="text-sm font-bold tabular-nums">{marks(r.finalMarks)}<span className="font-normal text-muted">/{marks(r.maxMarks)}</span></span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-5 py-6 text-sm text-muted">Marks appear here once your teachers publish them.</p>
                  )}
                </Card>
                <Card>
                  <CardHeader title="Announcements" actions={<Link href="/announcements" className="text-sm font-medium text-brand-600 hover:underline">All</Link>} />
                  {d.announcements.length ? (
                    <ul className="divide-y divide-line">
                      {d.announcements.map((a) => (
                        <li key={a.id} className="px-5 py-3">
                          <p className="flex items-start gap-2 text-sm font-medium"><Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />{a.title}</p>
                          <p className="ml-6 text-xs text-muted">{a.offeringTitle ?? 'Institution'} · {relative(a.publishedAt)}</p>
                          {a.isPinned && <Badge tone="warn" className="ml-6 mt-1">Pinned</Badge>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-5 py-6 text-sm text-muted">No announcements.</p>
                  )}
                </Card>
              </div>
            </div>
          </div>
        )}
      </QueryView>
    </>
  );
}
