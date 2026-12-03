'use client';
import { useQuery } from '@tanstack/react-query';
import { useOffering } from '@/components/course/context';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge, Notice, QueryView } from '@/components/ui/feedback';
import { get } from '@/lib/api';
import { marks } from '@/lib/format';
import { AssignmentList, type AsgRow } from '@/components/assess/assignment-list';

interface Comp { componentId: string; name: string; weight: number; itemCount: number; contribution: number; fraction: number; explanation: string }
interface Mine { scheme: { name: string; version: number; totalMarks: number; passingPercent: number | null }; mine: { finalized: boolean; total: number; totalMarks: number; percent?: number; components?: Comp[]; breakdown?: { components: Comp[]; percent: number } }; note: string }

export default function MyMarks() {
  const o = useOffering();
  const im = useQuery({ queryKey: ['internal-marks', o.id, 'me'], queryFn: () => get<Mine>(`/offerings/${o.id}/internal-marks`), enabled: !!o.assessmentSchemeId });
  const asg = useQuery({ queryKey: ['assignments', o.id], queryFn: () => get<AsgRow[]>(`/offerings/${o.id}/assignments`) });
  return (
    <div className="space-y-6">
      {o.assessmentSchemeId ? (
        <QueryView q={im}>
          {(d) => {
            const comps = d.mine.components ?? d.mine.breakdown?.components ?? [];
            return (
              <Card>
                <CardHeader title="Internal assessment" description={`${d.scheme.name} (v${d.scheme.version})`} actions={<div className="text-right"><p className="text-2xl font-bold tabular-nums">{marks(d.mine.total)}<span className="text-base font-medium text-muted"> / {marks(d.scheme.totalMarks)}</span></p>{d.mine.finalized ? <Badge tone="ok">Final</Badge> : <Badge tone="warn">Provisional</Badge>}</div>} />
                <CardBody className="space-y-4">
                  <Notice tone={d.mine.finalized ? 'ok' : 'info'}>{d.note}</Notice>
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {comps.map((c) => (
                      <li key={c.componentId} className="px-4 py-3">
                        <div className="flex items-baseline justify-between gap-3"><span className="font-medium">{c.name}</span><span className="tabular-nums font-semibold">{marks(Math.round(c.contribution * 100) / 100)} <span className="font-normal text-muted">/ {marks(c.weight)}</span></span></div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden><div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round(c.fraction * 100)}%` }} /></div>
                        <p className="mt-1 text-xs text-muted">{c.explanation}</p>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            );
          }}
        </QueryView>
      ) : (
        <Notice tone="neutral">This course doesn’t use an internal assessment scheme. Individual results are listed below.</Notice>
      )}
      <QueryView q={asg}>{(rows) => <AssignmentList rows={rows} staff={false} />}</QueryView>
    </div>
  );
}
