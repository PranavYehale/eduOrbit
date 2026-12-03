'use client';
import { useQuery } from '@tanstack/react-query';
import { Clock, ListChecks, Play, Send } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { correctAnswerText } from '@/components/assess/question-input';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/dialog';
import { Badge, Notice, QueryView, StateBadge } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get, post } from '@/lib/api';
import { fmtDateTime, marks } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { Question } from '@/lib/types';

interface StaffQ { id: string; offeringId: string; title: string; instructions: string | null; status: string; startAt: string; endAt: string; durationMinutes: number; maxAttempts: number; resultsReleasedAt: string | null; showResultsImmediately: boolean; questions: Question[]; totalMarks: number; access: { canManage: boolean } }
interface StudentQ { id: string; offeringId: string; title: string; instructions: string | null; status: string; startAt: string; endAt: string; durationMinutes: number; maxAttempts: number; questionCount: number; totalMarks: number; resultsReleased: boolean; attempts: { id: string; attemptNo: number; status: string; submittedAt: string | null; score: number | null; maxScore: number }[]; inProgressAttemptId: string | null; canStart: boolean; reason: string | null }

export default function QuizPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['quiz', id], queryFn: () => get<StaffQ | StudentQ>(`/quizzes/${id}`) });
  return <QueryView q={q}>{(d) => ('questions' in d ? <StaffView q={d} /> : <StudentView q={d} />)}</QueryView>;
}

function StudentView({ q }: { q: StudentQ }) {
  const router = useRouter();
  const confirm = useConfirm();
  const start = useAction(() => post<{ attemptId: string }>(`/quizzes/${q.id}/attempts`), { onSuccess: (r) => router.push(`/quiz-attempts/${r.attemptId}`) });
  return (
    <>
      {confirm.node}
      <PageHeader crumbs={[{ label: 'Course', href: `/courses/${q.offeringId}/quizzes` }, { label: q.title }]} title={q.title} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Before you begin" />
          <CardBody className="space-y-4">
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-brand-600" aria-hidden />{q.durationMinutes} minutes once you start</li>
              <li className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-brand-600" aria-hidden />{q.questionCount} questions · {marks(q.totalMarks)} marks</li>
              <li>Window: {fmtDateTime(q.startAt)} – {fmtDateTime(q.endAt)}</li>
              <li>Attempts allowed: {q.maxAttempts}</li>
            </ul>
            {q.instructions && <p className="prose-plain rounded-lg bg-canvas px-4 py-3 text-sm">{q.instructions}</p>}
            <p className="text-xs text-muted">Answers save as you go. If your connection drops, reopen the quiz to continue — the timer keeps running on the server. Leaving the quiz tab is recorded for your teacher’s information.</p>
            {q.inProgressAttemptId ? <Button onClick={() => router.push(`/quiz-attempts/${q.inProgressAttemptId}`)}><Play className="h-4 w-4" aria-hidden />Resume attempt</Button>
              : q.canStart ? <Button loading={start.isPending} onClick={async () => (await confirm.ask({ title: 'Start the quiz now?', body: `The ${q.durationMinutes}-minute timer starts immediately and cannot be paused.`, confirm: 'Start quiz' })) && start.mutate(undefined)}><Play className="h-4 w-4" aria-hidden />Start quiz</Button>
              : <Notice tone="neutral">{q.reason}</Notice>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Your attempts" />
          {q.attempts.length ? <ul className="divide-y divide-line">{q.attempts.map((a) => <li key={a.id}><Link href={`/quiz-attempts/${a.id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-canvas"><span>Attempt {a.attemptNo}<span className="block text-xs text-muted">{a.status === 'IN_PROGRESS' ? 'In progress' : fmtDateTime(a.submittedAt)}{a.status === 'AUTO_SUBMITTED' && ' · auto-submitted'}</span></span><span className="font-semibold tabular-nums">{a.score != null ? `${marks(a.score)}/${marks(a.maxScore)}` : a.status === 'IN_PROGRESS' ? '' : 'Pending'}</span></Link></li>)}</ul> : <p className="px-5 py-6 text-sm text-muted">Not attempted yet.</p>}
        </Card>
      </div>
    </>
  );
}

interface Res { attemptId: string; student: { name: string; rollNo: string | null }; attemptNo: number; status: string; startedAt: string; submittedAt: string | null; score: number | null; maxScore: number; focusLossCount: number }
function StaffView({ q }: { q: StaffQ }) {
  const confirm = useConfirm();
  const results = useQuery({ queryKey: ['quiz-results', q.id], queryFn: () => get<Res[]>(`/quizzes/${q.id}/results`) });
  const act = useAction((a: string) => post(`/quizzes/${q.id}/${a}`), { success: 'Quiz updated', invalidate: [['quiz', q.id], ['quiz-results', q.id], ['quizzes']] });
  return (
    <>
      {confirm.node}
      <PageHeader
        crumbs={[{ label: 'Course', href: `/courses/${q.offeringId}/quizzes` }, { label: q.title }]}
        title={q.title}
        meta={<><StateBadge status={q.status} /><span className="text-sm text-muted">{fmtDateTime(q.startAt)} – {fmtDateTime(q.endAt)} · {q.durationMinutes} min · {marks(q.totalMarks)} marks</span></>}
        actions={q.access.canManage && (
          <>
            {q.status === 'DRAFT' && <Button onClick={async () => (await confirm.ask({ title: 'Publish this quiz?', body: 'Students are notified and can attempt it during the window. Questions cannot be edited after the first attempt.', confirm: 'Publish' })) && act.mutate('publish')}><Send className="h-4 w-4" aria-hidden />Publish</Button>}
            {q.status === 'PUBLISHED' && <Button variant="secondary" onClick={() => act.mutate('close')}>Close quiz</Button>}
            {!q.showResultsImmediately && !q.resultsReleasedAt && q.status !== 'DRAFT' && <Button onClick={async () => (await confirm.ask({ title: 'Release results?', body: 'Students will see their score and the correct answers.', confirm: 'Release' })) && act.mutate('release-results')}>Release results</Button>}
            {q.resultsReleasedAt && <Badge tone="ok">Results released</Badge>}
          </>
        )}
      />
      <div className="space-y-6">
        <Card>
          <CardHeader title="Attempts" description="Tab-switch counts are informational signals only — they are not proof of malpractice." />
          <QueryView q={results}>
            {(rows) => rows.length ? (
              <TableWrap caption="Quiz attempts">
                <table className="table-base">
                  <thead><tr><th>Roll</th><th>Student</th><th>Attempt</th><th>Status</th><th>Submitted</th><th className="text-right">Score</th><th className="text-right">Left the tab</th></tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.attemptId}><td className="text-muted">{r.student.rollNo}</td><td className="font-medium">{r.student.name}</td><td>{r.attemptNo}</td><td><Badge tone={r.status === 'IN_PROGRESS' ? 'info' : r.status === 'AUTO_SUBMITTED' ? 'warn' : 'ok'}>{r.status.replace('_', ' ').toLowerCase()}</Badge></td><td className="text-muted">{fmtDateTime(r.submittedAt)}</td><td className="text-right font-semibold tabular-nums">{r.score != null ? `${marks(r.score)}/${marks(r.maxScore)}` : '—'}</td><td className="text-right tabular-nums text-muted">{r.focusLossCount}</td></tr>)}</tbody>
                </table>
              </TableWrap>
            ) : <p className="px-5 py-6 text-sm text-muted">No attempts yet.</p>}
          </QueryView>
        </Card>
        <Card>
          <CardHeader title="Questions" />
          <ol className="divide-y divide-line">{q.questions.map((x, i) => <li key={x.id} className="px-5 py-3 text-sm"><p className="font-medium">{i + 1}. {x.prompt} <span className="text-muted">({x.marks}{x.negativeMarks ? `, −${x.negativeMarks}` : ''})</span></p>{q.access.canManage && <p className="text-xs text-ok-600">Answer: {correctAnswerText(x)}</p>}</li>)}</ol>
        </Card>
      </div>
    </>
  );
}
