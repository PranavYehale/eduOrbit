'use client';
import { useQuery } from '@tanstack/react-query';
import { Scale } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { EmptyState, QueryView } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { fmtDateTime, marks } from '@/lib/format';

interface M { submissionId: string; assignmentTitle: string; offeringTitle: string; studentName: string; finalMarks: number; maxMarks: number; submittedAt: string }
export default function Moderation() {
  const q = useQuery({ queryKey: ['moderation'], queryFn: () => get<M[]>('/evaluations/moderation-queue') });
  return (
    <>
      <PageHeader title="Moderation" description="Evaluations of moderated assignments waiting for approval. You can’t moderate marks you awarded yourself." />
      <QueryView q={q}>
        {(rows) => rows.length ? (
          <Card>
            <TableWrap caption="Moderation queue">
              <table className="table-base">
                <thead><tr><th>Student</th><th>Assignment</th><th>Course</th><th className="text-right">Marks</th><th>Submitted</th><th /></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.submissionId}><td className="font-medium">{r.studentName}</td><td>{r.assignmentTitle}</td><td className="text-muted">{r.offeringTitle}</td><td className="text-right tabular-nums">{marks(r.finalMarks)}/{marks(r.maxMarks)}</td><td className="text-muted">{fmtDateTime(r.submittedAt)}</td><td className="text-right"><Link href={`/submissions/${r.submissionId}`} className="font-semibold text-brand-600 hover:underline">Review</Link></td></tr>)}</tbody>
              </table>
            </TableWrap>
          </Card>
        ) : <Card><EmptyState icon={Scale} title="Nothing to moderate">Evaluations appear here when an evaluator submits marks for a moderated assignment.</EmptyState></Card>}
      </QueryView>
    </>
  );
}
