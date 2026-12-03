'use client';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ClipboardCheck, Scale, Users, Video } from 'lucide-react';
import Link from 'next/link';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge, EmptyState, QueryView } from '@/components/ui/feedback';
import { PageHeader, Stat } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { fmtDateTime, marks, relative } from '@/lib/format';
import { useMe } from '@/lib/hooks';

interface D {
  semester: { name: string; label: string } | null;
  cards: { courses: number; students: number; toEvaluate: number; awaitingModeration: number };
  courses: { id: string; title: string; code: string; status: string; students: number; toEvaluate: number; assignments: number; roles: string[] }[];
  upcoming: { id: string; title: string; dueAt: string; offeringTitle: string }[];
  assignedToMe: { submissionId: string; assignmentTitle: string; offeringTitle: string; studentName: string; rollNo: string | null; lastSubmittedAt: string }[];
  moderation: { submissionId: string; assignmentTitle: string; studentName: string; finalMarks: number; maxMarks: number }[];
  sessions: { id: string; title: string; startAt: string; offeringTitle: string; offeringId: string }[];
}

export default function FacultyDashboard() {
  const me = useMe();
  const q = useQuery({ queryKey: ['dashboard', 'faculty'], queryFn: () => get<D>('/dashboard/faculty') });
  return (
    <>
      <PageHeader title={`Welcome, ${me.data?.firstName ?? ''}`} description={q.data?.semester ? `${q.data.semester.name} · ${q.data.semester.label}` : undefined} />
      <QueryView q={q}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Courses" value={d.cards.courses} icon={BookOpen} />
              <Stat label="Students" value={d.cards.students} icon={Users} />
              <Stat label="Submissions to evaluate" value={d.cards.toEvaluate} icon={ClipboardCheck} />
              <Stat label="Awaiting your moderation" value={d.cards.awaitingModeration} icon={Scale} />
            </div>
            <Card>
              <CardHeader title="Courses you teach" actions={<Link href="/faculty/courses" className="text-sm font-medium text-brand-600 hover:underline">Manage courses</Link>} />
              {d.courses.length ? (
                <TableWrap caption="Teaching courses">
                  <table className="table-base">
                    <thead><tr><th>Course</th><th>Your role</th><th className="text-right">Students</th><th className="text-right">Assignments</th><th className="text-right">To evaluate</th></tr></thead>
                    <tbody>
                      {d.courses.map((c) => (
                        <tr key={c.id}>
                          <td className="min-w-[220px]"><Link href={`/courses/${c.id}`} className="font-medium hover:text-brand-600">{c.title}</Link><span className="block text-xs text-muted">{c.code}{c.status === 'DRAFT' ? ' · Draft' : ''}</span></td>
                          <td>{c.roles.map((r) => <Badge key={r} tone={r === 'OWNER' ? 'brand' : 'neutral'} className="mr-1">{r.charAt(0) + r.slice(1).toLowerCase()}</Badge>)}</td>
                          <td className="text-right tabular-nums">{c.students}</td>
                          <td className="text-right tabular-nums">{c.assignments}</td>
                          <td className="text-right tabular-nums">{c.toEvaluate ? <Link href={`/courses/${c.id}/assignments`} className="font-semibold text-amber-700 hover:underline">{c.toEvaluate}</Link> : '0'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              ) : (
                <EmptyState icon={BookOpen} title="You’re not teaching any course yet" action={<Link href="/faculty/courses" className="text-sm font-semibold text-brand-600 hover:underline">Create a course</Link>} />
              )}
            </Card>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader title="Assigned to you for evaluation" actions={<Link href="/evaluator/dashboard" className="text-sm font-medium text-brand-600 hover:underline">All</Link>} />
                {d.assignedToMe.length ? (
                  <ul className="divide-y divide-line">
                    {d.assignedToMe.map((s) => (
                      <li key={s.submissionId}><Link href={`/submissions/${s.submissionId}`} className="block px-5 py-3 hover:bg-canvas"><span className="font-medium">{s.studentName}</span> <span className="text-xs text-muted">{s.rollNo && `· Roll ${s.rollNo}`}</span><span className="block text-xs text-muted">{s.assignmentTitle} · submitted {relative(s.lastSubmittedAt)}</span></Link></li>
                    ))}
                  </ul>
                ) : <p className="px-5 py-6 text-sm text-muted">Nothing assigned to you right now.</p>}
              </Card>
              <Card>
                <CardHeader title="Waiting for your moderation" actions={<Link href="/faculty/moderation" className="text-sm font-medium text-brand-600 hover:underline">All</Link>} />
                {d.moderation.length ? (
                  <ul className="divide-y divide-line">
                    {d.moderation.map((m) => <li key={m.submissionId}><Link href={`/submissions/${m.submissionId}`} className="flex justify-between gap-3 px-5 py-3 hover:bg-canvas"><span><span className="font-medium">{m.studentName}</span><span className="block text-xs text-muted">{m.assignmentTitle}</span></span><span className="tabular-nums">{marks(m.finalMarks)}/{marks(m.maxMarks)}</span></Link></li>)}
                  </ul>
                ) : <p className="px-5 py-6 text-sm text-muted">No evaluations need moderation.</p>}
              </Card>
              <Card>
                <CardHeader title="Upcoming deadlines" />
                {d.upcoming.length ? <ul className="divide-y divide-line">{d.upcoming.map((a) => <li key={a.id}><Link href={`/assignments/${a.id}`} className="block px-5 py-3 hover:bg-canvas"><span className="font-medium">{a.title}</span><span className="block text-xs text-muted">{a.offeringTitle} · due {fmtDateTime(a.dueAt)}</span></Link></li>)}</ul> : <p className="px-5 py-6 text-sm text-muted">No upcoming deadlines.</p>}
              </Card>
              <Card>
                <CardHeader title="Upcoming sessions" />
                {d.sessions.length ? <ul className="divide-y divide-line">{d.sessions.map((s) => <li key={s.id} className="flex gap-3 px-5 py-3"><Video className="mt-0.5 h-4 w-4 text-violet-500" aria-hidden /><Link href={`/courses/${s.offeringId}/sessions`} className="hover:text-brand-600"><span className="font-medium">{s.title}</span><span className="block text-xs text-muted">{s.offeringTitle} · {fmtDateTime(s.startAt)}</span></Link></li>)}</ul> : <p className="px-5 py-6 text-sm text-muted">No sessions scheduled.</p>}
              </Card>
            </div>
          </div>
        )}
      </QueryView>
    </>
  );
}
