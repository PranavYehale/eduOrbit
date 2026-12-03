'use client';
import { useQuery } from '@tanstack/react-query';
import { GraduationCap } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { EmptyState, QueryView } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { fmtDate, marks } from '@/lib/format';

interface R { assignmentId: string; title: string; offeringId: string; offeringTitle: string; maxMarks: number; finalMarks: number; latePenalty: number; percent: number; publishedAt: string }

export default function Results() {
  const q = useQuery({ queryKey: ['me', 'results'], queryFn: () => get<R[]>('/me/results') });
  return (
    <>
      <PageHeader title="Results" description="Marks your teachers have published. Unpublished evaluations are not shown." />
      <QueryView q={q}>
        {(rows) =>
          rows.length ? (
            <Card>
              <TableWrap caption="Published results">
                <table className="table-base">
                  <thead><tr><th>Assessment</th><th>Course</th><th className="text-right">Marks</th><th className="text-right">Score</th><th>Published</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.assignmentId}>
                        <td className="min-w-[200px]"><Link href={`/assignments/${r.assignmentId}`} className="font-medium hover:text-brand-600">{r.title}</Link>{r.latePenalty > 0 && <span className="block text-xs text-amber-700">Late penalty −{marks(r.latePenalty)}</span>}</td>
                        <td><Link href={`/courses/${r.offeringId}`} className="text-muted hover:text-brand-600">{r.offeringTitle}</Link></td>
                        <td className="text-right font-semibold tabular-nums">{marks(r.finalMarks)} / {marks(r.maxMarks)}</td>
                        <td className="text-right tabular-nums">{r.percent}%</td>
                        <td className="whitespace-nowrap text-muted">{fmtDate(r.publishedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Card>
          ) : (
            <Card><EmptyState icon={GraduationCap} title="No published results yet">You’ll be notified when your teachers publish marks.</EmptyState></Card>
          )
        }
      </QueryView>
    </>
  );
}
