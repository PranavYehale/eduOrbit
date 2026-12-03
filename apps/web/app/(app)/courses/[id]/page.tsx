'use client';
import { ExternalLink, Star } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useOffering } from '@/components/course/context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge, Notice } from '@/components/ui/feedback';
import { Meter } from '@/components/ui/orbit';
import { post } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { hasRole, useAction, useMe } from '@/lib/hooks';

export default function Overview() {
  const o = useOffering();
  const me = useMe();
  const qc = useQueryClient();
  const enroll = useAction(() => post<{ status: string }>(`/offerings/${o.id}/enroll-request`), {
    success: (r) => (r.status === 'PENDING' ? 'Request sent to the course owner' : 'Enrolled'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['offering', o.id] }),
  });
  const p = o.progress;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        {o.preview && (
          <Notice tone="info" title="Course preview">
            {o.access.enrollmentStatus === 'PENDING' ? 'Your enrollment request is waiting for approval.' : 'Enroll to see materials, assignments and discussions.'}
            {hasRole(me.data, 'STUDENT') && o.access.enrollmentStatus !== 'PENDING' && (o.enrollmentMode === 'OPEN' || o.enrollmentMode === 'APPROVAL') && (
              <div className="mt-3"><Button size="sm" loading={enroll.isPending} onClick={() => enroll.mutate(undefined)}>{o.enrollmentMode === 'OPEN' ? 'Enroll now' : 'Request to join'}</Button></div>
            )}
          </Notice>
        )}
        <Card>
          <CardHeader title="About this course" />
          <CardBody className="space-y-4">
            <p className="prose-plain text-sm">{o.description || o.course.title}</p>
            {o.learningOutcomes.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">What you’ll be able to do</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{o.learningOutcomes.map((l) => <li key={l}>{l}</li>)}</ul>
              </div>
            )}
            {o.prerequisites && <div><h3 className="text-sm font-semibold">Prerequisites</h3><p className="prose-plain mt-1 text-sm text-muted">{o.prerequisites}</p></div>}
          </CardBody>
        </Card>
        {p && p.total > 0 && (
          <Card>
            <CardHeader title="Your progress by activity" description="Required items only. Completing an activity is separate from the marks you score." />
            <CardBody className="grid gap-3 sm:grid-cols-2">
              {([['material', 'Materials'], ['video', 'Videos'], ['assignment', 'Assignments'], ['quiz', 'Quizzes'], ['webinar', 'Sessions attended']] as const)
                .filter(([k]) => p[k].total > 0)
                .map(([k, label]) => (
                  <div key={k}><p className="mb-1 text-sm">{label}</p><Meter done={p[k].done} total={p[k].total} /></div>
                ))}
            </CardBody>
          </Card>
        )}
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Course details" />
          <CardBody>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Code</dt><dd>{o.course.code}</dd>
              <dt className="text-muted">Type</dt><dd className="capitalize">{o.course.type.toLowerCase()}</dd>
              <dt className="text-muted">Credits</dt><dd>{o.course.credits}</dd>
              <dt className="text-muted">Department</dt><dd>{o.course.departmentCode}</dd>
              <dt className="text-muted">Term</dt><dd>{o.semester.name}</dd>
              {o.startDate && <><dt className="text-muted">Runs</dt><dd>{fmtDate(o.startDate)} – {fmtDate(o.endDate)}</dd></>}
              {o.scheme && <><dt className="text-muted">Assessment</dt><dd>{o.scheme.name} (v{o.scheme.version}, {o.scheme.totalMarks} marks)</dd></>}
              {o.certificateEnabled && <><dt className="text-muted">Certificate</dt><dd>At {o.certificateMinCompletion}% completion{o.certificateMinPercent != null ? ` and ${o.certificateMinPercent}% score` : ''}</dd></>}
              {o.rating != null && <><dt className="text-muted">Rating</dt><dd className="flex items-center gap-1"><Star className="h-4 w-4 fill-amber-500 text-amber-500" aria-hidden />{o.rating} ({o.ratingCount})</dd></>}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Teaching team" />
          <ul className="divide-y divide-line">
            {o.staff.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                <span>{s.name}{s.email && <span className="block text-xs text-muted">{s.email}</span>}</span>
                <Badge tone={s.role === 'OWNER' ? 'brand' : s.role === 'EVALUATOR' ? 'violet' : 'neutral'}>{s.role === 'OWNER' ? 'Course owner' : s.role === 'INSTRUCTOR' ? 'Instructor' : 'Evaluator'}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        {o.usefulLinks.length > 0 && (
          <Card>
            <CardHeader title="Useful links" />
            <ul className="divide-y divide-line">
              {o.usefulLinks.map((l) => (
                <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm hover:bg-canvas"><span>{l.title}</span><ExternalLink className="h-4 w-4 text-muted" aria-hidden /></a></li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
