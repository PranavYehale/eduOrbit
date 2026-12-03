'use client';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState, QueryView } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { Meter, OrbitProgress } from '@/components/ui/orbit';
import { PageHeader } from '@/components/ui/page';
import { TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import type { Progress } from '@/lib/types';

type Row = { id: string; title: string; code: string; progress: Progress };
const COLS: { key: keyof Pick<Progress, 'video' | 'material' | 'assignment' | 'webinar' | 'quiz'>; label: string }[] = [
  { key: 'material', label: 'Materials' },
  { key: 'video', label: 'Videos' },
  { key: 'assignment', label: 'Assignments' },
  { key: 'quiz', label: 'Quizzes' },
  { key: 'webinar', label: 'Sessions' },
];

export default function ProgressPage() {
  const q = useQuery({ queryKey: ['me', 'progress'], queryFn: () => get<Row[]>('/me/progress') });
  const [s, setS] = useState('');
  return (
    <>
      <PageHeader title="Learning progress" description="Activity completion across your courses. This tracks what you’ve done, not your marks — see Results for scores." />
      <QueryView q={q}>
        {(rows) => {
          const shown = rows.filter((r) => `${r.title} ${r.code}`.toLowerCase().includes(s.toLowerCase()));
          const used = COLS.filter((c) => rows.some((r) => r.progress[c.key].total > 0));
          return rows.length ? (
            <Card>
              <CardHeader title="By course" description="Only required, released items count. Columns with nothing to do are hidden." actions={<Input aria-label="Search courses" placeholder="Search" value={s} onChange={(e) => setS(e.target.value)} className="w-48" />} />
              <TableWrap caption="Course progress">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Course</th>
                      {used.map((c) => <th key={c.key}>{c.label}</th>)}
                      <th>Overall</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.id}>
                        <td className="min-w-[220px]">
                          <Link href={`/courses/${r.id}`} className="font-medium hover:text-brand-600">{r.title}</Link>
                          <span className="block text-xs text-muted">{r.code}</span>
                        </td>
                        {used.map((c) => <td key={c.key}><Meter done={r.progress[c.key].done} total={r.progress[c.key].total} /></td>)}
                        <td><div className="flex items-center gap-2"><OrbitProgress value={r.progress.percent} size={44} stroke={4} /><span className="text-xs text-muted tabular-nums">{r.progress.done}/{r.progress.total}</span></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Card>
          ) : (
            <Card><EmptyState icon={TrendingUp} title="No courses yet">Your progress will appear once you join a course.</EmptyState></Card>
          );
        }}
      </QueryView>
    </>
  );
}
