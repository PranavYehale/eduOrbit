'use client';
import { useQuery } from '@tanstack/react-query';
import { FileQuestion } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Badge, EmptyState, QueryView } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

interface Q { id: string; title: string; offeringId: string; offeringTitle: string; startAt: string; endAt: string; status: string; attempts: number }
export default function MyQuizzes() {
  const q = useQuery({ queryKey: ['me', 'quizzes'], queryFn: () => get<Q[]>('/me/quizzes') });
  const now = Date.now();
  return (
    <>
      <PageHeader title="Tests & quizzes" description="Timed assessments across your courses." />
      <QueryView q={q}>
        {(rows) => rows.length ? (
          <Card><TableWrap caption="Quizzes"><table className="table-base"><thead><tr><th>Quiz</th><th>Course</th><th>Window (IST)</th><th>Status</th></tr></thead><tbody>
            {rows.map((r) => { const open = r.status === 'PUBLISHED' && +new Date(r.startAt) <= now && +new Date(r.endAt) >= now; return (
              <tr key={r.id}><td><Link href={`/quizzes/${r.id}`} className="font-medium hover:text-brand-600">{r.title}</Link></td><td className="text-muted">{r.offeringTitle}</td><td className="whitespace-nowrap text-sm">{fmtDateTime(r.startAt)} – {fmtDateTime(r.endAt)}</td><td>{r.attempts ? <Badge tone="ok">Attempted</Badge> : open ? <Badge tone="info">Open now</Badge> : +new Date(r.startAt) > now ? <Badge>Upcoming</Badge> : <Badge tone="bad">Missed</Badge>}</td></tr>
            ); })}
          </tbody></table></TableWrap></Card>
        ) : <Card><EmptyState icon={FileQuestion} title="No quizzes yet" /></Card>}
      </QueryView>
    </>
  );
}
