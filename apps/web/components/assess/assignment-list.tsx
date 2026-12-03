'use client';
import { ASSIGNMENT_KIND_LABELS, type AssignmentKind } from '@eduorbit/shared';
import { ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { EmptyState, StateBadge, SubmissionBadge } from '@/components/ui/feedback';
import { TableWrap } from '@/components/ui/table';
import { fmtDateTime, marks, relative } from '@/lib/format';

export interface AsgRow {
  id: string; title: string; kind: string; status: string; unitTitle: string | null; dueAt: string; maxMarks: number; isRequired: boolean;
  stats?: { students: number; submitted: number; late: number; evaluated: number; published: number; missing: number };
  mySubmission?: { status: string; finalMarks: number | null };
  offering?: { id: string; title: string; courseCode: string };
}

export function AssignmentList({ rows, staff, showCourse }: { rows: AsgRow[]; staff: boolean; showCourse?: boolean }) {
  if (!rows.length) return <Card><EmptyState icon={ClipboardList} title="No assignments yet">{staff ? 'Create one to get started.' : 'Assignments will appear here when published.'}</EmptyState></Card>;
  return (
    <Card>
      <TableWrap caption="Assignments">
        <table className="table-base">
          <thead>
            <tr>
              <th>Assignment</th>
              {showCourse && <th>Course</th>}
              <th>Due</th>
              <th className="text-right">Marks</th>
              {staff ? <><th>Status</th><th>Submitted</th><th>Evaluated</th><th>Published</th></> : <><th>Your status</th><th className="text-right">Score</th></>}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const past = new Date(a.dueAt) < new Date();
              return (
                <tr key={a.id}>
                  <td className="min-w-[240px]">
                    <Link href={`/assignments/${a.id}`} className="font-medium hover:text-brand-600">{a.title}</Link>
                    <span className="block text-xs text-muted">{ASSIGNMENT_KIND_LABELS[a.kind as AssignmentKind] ?? a.kind}{a.unitTitle ? ` · ${a.unitTitle}` : ''}{!a.isRequired ? ' · Optional' : ''}</span>
                  </td>
                  {showCourse && <td className="text-muted">{a.offering?.courseCode} · {a.offering?.title}</td>}
                  <td className="whitespace-nowrap"><span title={fmtDateTime(a.dueAt)} className={past ? 'text-muted' : ''}>{fmtDateTime(a.dueAt)}</span><span className="block text-xs text-muted">{relative(a.dueAt)}</span></td>
                  <td className="text-right tabular-nums">{marks(a.maxMarks)}</td>
                  {staff && a.stats ? (
                    <>
                      <td><StateBadge status={a.status} /></td>
                      <td className="whitespace-nowrap tabular-nums"><Link href={`/assignments/${a.id}/submissions`} className="hover:text-brand-600">{a.stats.submitted}/{a.stats.students}</Link>{a.stats.late > 0 && <span className="ml-1 text-xs text-amber-700">({a.stats.late} late)</span>}</td>
                      <td className="tabular-nums">{a.stats.evaluated}</td>
                      <td className="tabular-nums">{a.stats.published}</td>
                    </>
                  ) : (
                    <>
                      <td><SubmissionBadge status={a.mySubmission?.status ?? 'NOT_STARTED'} /></td>
                      <td className="text-right font-semibold tabular-nums">{a.mySubmission?.finalMarks != null ? `${marks(a.mySubmission.finalMarks)}/${marks(a.maxMarks)}` : '—'}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
    </Card>
  );
}
