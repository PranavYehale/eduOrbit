'use client';
import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, Circle, Download } from 'lucide-react';
import Link from 'next/link';
import { useOffering } from '@/components/course/context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Notice, QueryView } from '@/components/ui/feedback';
import { Meter, OrbitProgress } from '@/components/ui/orbit';
import { get, post } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { Progress } from '@/lib/types';

interface S { enabled: boolean; threshold: number; minMarksPercent: number | null; progress: Progress; marksPercent: number | null; eligible: boolean; reasons: string[]; certificate: { id: string; serial: string; issuedAt: string; revokedAt: string | null; revokeReason: string | null } | null }

export default function Certificate() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['certificate', o.id], queryFn: () => get<S>(`/offerings/${o.id}/certificate`) });
  const issue = useAction(() => post(`/offerings/${o.id}/certificate`), { success: 'Certificate generated', invalidate: [['certificate', o.id], ['me', 'certificates']] });
  return (
    <QueryView q={q}>
      {(s) => {
        if (!s.enabled) return <Notice tone="neutral">This course doesn’t offer a certificate.</Notice>;
        const p = s.progress;
        const rows = ([['material', 'Materials'], ['video', 'Videos'], ['assignment', 'Assignments'], ['quiz', 'Quizzes'], ['webinar', 'Sessions']] as const).filter(([k]) => p[k].total > 0);
        const done = (p.percent ?? 0) >= s.threshold;
        return (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Requirements" description="Your teacher sets these for this course." />
              <CardBody className="space-y-5">
                <div className="flex items-center gap-4">
                  <OrbitProgress value={p.percent} size={80} stroke={7} />
                  <div className="space-y-1 text-sm">
                    <p className="flex items-center gap-2">{done ? <CheckCircle2 className="h-4 w-4 text-ok-600" aria-hidden /> : <Circle className="h-4 w-4 text-muted" aria-hidden />}Complete at least {s.threshold}% of required activities <span className="text-muted">(now {p.percent ?? 0}%)</span></p>
                    {s.minMarksPercent != null && <p className="flex items-center gap-2">{(s.marksPercent ?? 0) >= s.minMarksPercent ? <CheckCircle2 className="h-4 w-4 text-ok-600" aria-hidden /> : <Circle className="h-4 w-4 text-muted" aria-hidden />}Score at least {s.minMarksPercent}% in assessed work <span className="text-muted">(now {s.marksPercent ?? 0}%)</span></p>}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">{rows.map(([k, l]) => <div key={k}><p className="mb-1 text-sm">{l}</p><Meter done={p[k].done} total={p[k].total} /></div>)}</div>
                {!s.eligible && !s.certificate && <Notice tone="info">{s.reasons.join(' ')} <Link href={`/courses/${o.id}/content`} className="font-semibold text-brand-600 hover:underline">Continue the course</Link></Notice>}
              </CardBody>
            </Card>
            <Card>
              <CardBody className="flex flex-col items-center py-8 text-center">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-amber-50 text-amber-700"><Award className="h-8 w-8" aria-hidden /></span>
                {s.certificate?.revokedAt ? (
                  <><p className="mt-3 font-semibold">Certificate revoked</p><p className="text-sm text-muted">{s.certificate.revokeReason}</p></>
                ) : s.certificate ? (
                  <>
                    <p className="mt-3 font-semibold">Issued {fmtDate(s.certificate.issuedAt)}</p>
                    <p className="font-mono text-xs text-muted">{s.certificate.serial}</p>
                    <a href={`/api/v1/certificates/${s.certificate.id}/pdf`} target="_blank" rel="noopener" className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"><Download className="h-4 w-4" aria-hidden />Download PDF</a>
                    <Link href={`/verify/${s.certificate.serial}`} className="mt-2 text-sm text-brand-600 hover:underline">Public verification page</Link>
                  </>
                ) : (
                  <>
                    <p className="mt-3 font-semibold">{s.eligible ? 'You’re eligible' : 'Not yet eligible'}</p>
                    <Button className="mt-4" disabled={!s.eligible} loading={issue.isPending} onClick={() => issue.mutate(undefined)}>Generate certificate</Button>
                  </>
                )}
              </CardBody>
            </Card>
          </div>
        );
      }}
    </QueryView>
  );
}
