'use client';
import { useQuery } from '@tanstack/react-query';
import { FileQuestion, Plus } from 'lucide-react';
import Link from 'next/link';
import { useOffering } from '@/components/course/context';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, EmptyState, QueryView, StateBadge } from '@/components/ui/feedback';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { fmtDateTime, marks } from '@/lib/format';

interface Q { id: string; title: string; status: string; startAt: string; endAt: string; durationMinutes: number; maxAttempts: number; questionCount: number; totalMarks: number; resultsReleased: boolean; attemptCount?: number; myAttempts?: { status: string; score: number | null; maxScore: number }[] }

export default function Quizzes() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['quizzes', o.id], queryFn: () => get<Q[]>(`/offerings/${o.id}/quizzes`) });
  const staff = o.access.canManage || o.access.isOverseer;
  const now = Date.now();
  return (
    <>
      {o.access.canManage && <div className="mb-4 flex justify-end"><ButtonLink href={`/quizzes/new?offeringId=${o.id}`}><Plus className="h-4 w-4" aria-hidden />New quiz</ButtonLink></div>}
      <QueryView q={q}>
        {(rows) => rows.length ? (
          <Card>
            <TableWrap caption="Tests and quizzes">
              <table className="table-base">
                <thead><tr><th>Quiz</th><th>Window (IST)</th><th>Duration</th><th className="text-right">Marks</th>{staff ? <><th>Status</th><th className="text-right">Attempts</th></> : <><th>Your result</th></>}</tr></thead>
                <tbody>
                  {rows.map((x) => {
                    const open = x.status === 'PUBLISHED' && +new Date(x.startAt) <= now && +new Date(x.endAt) >= now;
                    const mine = x.myAttempts?.filter((a) => a.status !== 'IN_PROGRESS') ?? [];
                    return (
                      <tr key={x.id}>
                        <td className="min-w-[200px]"><Link href={`/quizzes/${x.id}`} className="font-medium hover:text-brand-600">{x.title}</Link><span className="block text-xs text-muted">{x.questionCount} questions · {x.maxAttempts} attempt{x.maxAttempts > 1 ? 's' : ''}</span></td>
                        <td className="whitespace-nowrap text-sm">{fmtDateTime(x.startAt)}<span className="block text-xs text-muted">to {fmtDateTime(x.endAt)}</span></td>
                        <td>{x.durationMinutes} min</td>
                        <td className="text-right tabular-nums">{marks(x.totalMarks)}</td>
                        {staff ? <><td>{open ? <Badge tone="ok">Open now</Badge> : <StateBadge status={x.status} />}</td><td className="text-right tabular-nums">{x.attemptCount}</td></> : (
                          <td>{mine.length ? (x.resultsReleased ? <span className="font-semibold tabular-nums">{marks(Math.max(...mine.map((m) => m.score ?? 0)))}/{marks(x.totalMarks)}</span> : <Badge tone="info">Submitted · results pending</Badge>) : open ? <Link href={`/quizzes/${x.id}`} className="text-sm font-semibold text-brand-600 hover:underline">Start quiz</Link> : +new Date(x.startAt) > now ? <Badge>Opens soon</Badge> : <Badge tone="bad">Missed</Badge>}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
          </Card>
        ) : <Card><EmptyState icon={FileQuestion} title="No tests or quizzes yet" /></Card>}
      </QueryView>
    </>
  );
}
