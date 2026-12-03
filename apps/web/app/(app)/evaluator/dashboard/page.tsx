'use client';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck } from 'lucide-react';
import Link from 'next/link';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState, QueryView, SubmissionBadge } from '@/components/ui/feedback';
import { PageHeader, Stat } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

interface Row { submissionId: string; status: string; assignmentId: string; assignmentTitle: string; maxMarks: number; dueAt: string; offeringTitle: string; courseCode: string; lastSubmittedAt: string; studentName: string; rollNo: string | null }
interface Q { pending: Row[]; done: Row[]; counts: { pending: number; done: number; returned: number } }

function Table({ rows }: { rows: Row[] }) {
  return (
    <TableWrap caption="Submissions">
      <table className="table-base">
        <thead><tr><th>Student</th><th>Assignment</th><th>Course</th><th>Submitted</th><th>Status</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.submissionId}>
              <td className="font-medium">{r.studentName}{r.rollNo && <span className="block text-xs text-muted">Roll {r.rollNo}</span>}</td>
              <td><Link href={`/assignments/${r.assignmentId}/submissions`} className="hover:text-brand-600">{r.assignmentTitle}</Link></td>
              <td className="text-muted">{r.courseCode}</td>
              <td className="whitespace-nowrap text-muted">{fmtDateTime(r.lastSubmittedAt)}</td>
              <td><SubmissionBadge status={r.status} /></td>
              <td className="text-right"><Link href={`/submissions/${r.submissionId}`} className="font-semibold text-brand-600 hover:underline">Open</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

export default function EvaluatorDashboard() {
  const q = useQuery({ queryKey: ['evaluator', 'queue'], queryFn: () => get<Q>('/evaluations/my-queue') });
  return (
    <>
      <PageHeader title="Assigned to me" description="Submissions you have been asked to evaluate. You only see students and courses you’re assigned to." />
      <QueryView q={q}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid grid-cols-3 gap-3"><Stat label="Pending" value={d.counts.pending} /><Stat label="Evaluated" value={d.counts.done} /><Stat label="Returned to students" value={d.counts.returned} /></div>
            <Card><CardHeader title="Waiting for evaluation" description="Oldest first" />{d.pending.length ? <Table rows={d.pending} /> : <EmptyState icon={ClipboardCheck} title="You’re all caught up">New submissions assigned to you will appear here.</EmptyState>}</Card>
            {d.done.length > 0 && <Card><CardHeader title="Recently evaluated" /><Table rows={d.done} /></Card>}
          </div>
        )}
      </QueryView>
    </>
  );
}
