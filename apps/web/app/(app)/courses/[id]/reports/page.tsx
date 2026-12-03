'use client';
import { useQuery } from '@tanstack/react-query';
import { Download, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useOffering } from '@/components/course/context';
import { Bars } from '@/components/ui/bars';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { QueryView } from '@/components/ui/feedback';
import { TableWrap } from '@/components/ui/table';
import { downloadFrom, get } from '@/lib/api';
import { fmtDate, marks } from '@/lib/format';

interface R {
  assignments: { id: string; title: string; maxMarks: number; dueAt: string; students: number; submitted: number; late: number; missing: number; published: number; submissionRate: number | null; avgMarks: number | null; minMarks: number | null; maxObtained: number | null; turnaroundHours: number | null }[];
  distribution: { range: string; count: number }[];
  atRisk: { studentId: string; name: string; rollNo: string | null; completion: number | null; avgPercent: number | null; missing: number }[];
  notes: string;
}

export default function Reports() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['course-report', o.id], queryFn: () => get<R>(`/reports/course-performance/${o.id}`) });
  return (
    <QueryView q={q}>
      {(r) => (
        <div className="space-y-6">
          <p className="text-sm text-muted">{r.notes}</p>
          <Card>
            <CardHeader title="Assignment summary" actions={<Button size="sm" variant="secondary" onClick={() => downloadFrom(`/reports/course-performance/${o.id}/csv`)}><Download className="h-4 w-4" aria-hidden />CSV</Button>} />
            <TableWrap caption="Assignment summary">
              <table className="table-base">
                <thead><tr><th>Assignment</th><th>Due</th><th className="text-right">Submitted</th><th className="text-right">Late</th><th className="text-right">Missing</th><th className="text-right">Published</th><th className="text-right">Average</th><th className="text-right">Range</th><th className="text-right">Avg. turnaround</th></tr></thead>
                <tbody>
                  {r.assignments.map((a) => (
                    <tr key={a.id}>
                      <td className="min-w-[200px]"><Link href={`/assignments/${a.id}/submissions`} className="font-medium hover:text-brand-600">{a.title}</Link></td>
                      <td className="whitespace-nowrap text-muted">{fmtDate(a.dueAt)}</td>
                      <td className="text-right tabular-nums">{a.submitted}/{a.students}<span className="block text-xs text-muted">{a.submissionRate ?? 0}%</span></td>
                      <td className="text-right tabular-nums">{a.late}</td>
                      <td className={`text-right tabular-nums ${a.missing ? 'text-bad-600' : ''}`}>{a.missing}</td>
                      <td className="text-right tabular-nums">{a.published}</td>
                      <td className="text-right tabular-nums">{a.avgMarks != null ? `${marks(a.avgMarks)}/${marks(a.maxMarks)}` : '—'}</td>
                      <td className="text-right tabular-nums text-muted">{a.minMarks != null ? `${marks(a.minMarks)}–${marks(a.maxObtained)}` : '—'}</td>
                      <td className="text-right tabular-nums text-muted">{a.turnaroundHours != null ? `${a.turnaroundHours} h` : '—'}</td>
                    </tr>
                  ))}
                  {r.assignments.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-muted">No published assignments yet.</td></tr>}
                </tbody>
              </table>
            </TableWrap>
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Score distribution" description="Published assignment marks, as % of maximum" />
              <CardBody><Bars label="Number of published results in each score range" valueLabel="Results" data={r.distribution.map((d) => ({ label: d.range.split('–')[0], value: d.count }))} /></CardBody>
            </Card>
            <Card>
              <CardHeader title="Students who may need support" description="Low completion, low average, or two or more missing submissions" />
              {r.atRisk.length ? (
                <ul className="divide-y divide-line">
                  {r.atRisk.map((s) => (
                    <li key={s.studentId} className="flex items-start gap-3 px-5 py-3 text-sm">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
                      <div className="min-w-0 flex-1"><p className="font-medium">{s.name} {s.rollNo && <span className="text-xs text-muted">· Roll {s.rollNo}</span>}</p><p className="text-xs text-muted">Completion {s.completion ?? '—'}% · Average {s.avgPercent ?? '—'}% · {s.missing} missing</p></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-6 text-sm text-muted">No students flagged.</p>}
            </Card>
          </div>
        </div>
      )}
    </QueryView>
  );
}
