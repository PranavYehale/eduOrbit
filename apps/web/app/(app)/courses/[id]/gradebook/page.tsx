'use client';
import { useQuery } from '@tanstack/react-query';
import { useOffering } from '@/components/course/context';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge, QueryView } from '@/components/ui/feedback';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { marks } from '@/lib/format';

interface Cell { published: number | null; working: { marks: number | null; status: string } | null }
interface GB {
  columns: { id: string; title: string; source: string; maximum: number; componentKey: string | null }[];
  rows: { student: { id: string; name: string; rollNo: string | null }; cells: Record<string, Cell>; internal: { total: number; totalMarks: number } | null }[];
  scheme: { name: string; version: number; totalMarks: number } | null;
  stats: { id: string; publishedCount: number; average: number | null; max: number | null; min: number | null }[];
}

export default function Gradebook() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['gradebook', o.id], queryFn: () => get<GB>(`/offerings/${o.id}/gradebook`) });
  return (
    <QueryView q={q}>
      {(g) => (
        <Card>
          <CardHeader title="Gradebook" description="Bold = published to the student. Grey italic = evaluated but not yet published. Internal total uses published marks only." />
          <TableWrap caption="Gradebook">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-white">Student</th>
                  {g.columns.map((c) => <th key={c.id} className="min-w-[110px] text-right"><span className="block max-w-[160px] truncate" title={c.title}>{c.title}</span><span className="font-normal">/{marks(c.maximum)}{c.componentKey ? ` · ${c.componentKey}` : ''}{c.source === 'MANUAL' ? ' · manual' : c.source === 'QUIZ' ? ' · quiz' : ''}</span></th>)}
                  {g.scheme && <th className="text-right">Internal<span className="block font-normal">/{g.scheme.totalMarks}</span></th>}
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.student.id}>
                    <td className="sticky left-0 z-10 min-w-[170px] bg-white"><span className="font-medium">{r.student.name}</span><span className="block text-xs text-muted">{r.student.rollNo ?? ''}</span></td>
                    {g.columns.map((c) => {
                      const cell = r.cells[c.id];
                      return (
                        <td key={c.id} className="text-right tabular-nums">
                          {cell?.published != null ? <span className="font-semibold">{marks(cell.published)}</span> : cell?.working?.marks != null ? <span className="italic text-muted" title={`Not published (${cell.working.status.toLowerCase()})`}>{marks(cell.working.marks)}</span> : <span className="text-muted">—</span>}
                        </td>
                      );
                    })}
                    {g.scheme && <td className="text-right font-bold tabular-nums">{r.internal ? marks(r.internal.total) : '—'}</td>}
                  </tr>
                ))}
              </tbody>
              {g.rows.length > 0 && (
                <tfoot>
                  <tr className="bg-canvas text-xs text-muted">
                    <td className="sticky left-0 bg-canvas px-3 py-2 font-semibold">Average (published)</td>
                    {g.columns.map((c) => { const s = g.stats.find((x) => x.id === c.id); return <td key={c.id} className="px-3 py-2 text-right tabular-nums">{s?.average != null ? marks(s.average) : '—'}<span className="block">{s?.publishedCount ?? 0} published</span></td>; })}
                    {g.scheme && <td />}
                  </tr>
                </tfoot>
              )}
            </table>
          </TableWrap>
          {g.columns.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted">No assessed items yet. Publish an assignment or quiz to see it here. <Badge>Tip</Badge> Manual marks (e.g. offline unit tests) can be added under Internal marks.</p>}
        </Card>
      )}
    </QueryView>
  );
}
