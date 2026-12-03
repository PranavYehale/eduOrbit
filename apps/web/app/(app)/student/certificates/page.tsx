'use client';
import { useQuery } from '@tanstack/react-query';
import { Award, Download } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Badge, EmptyState, QueryView } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { get } from '@/lib/api';
import { fmtDate } from '@/lib/format';

interface C { id: string; serial: string; offeringId: string; offeringTitle: string; courseCode: string; issuedAt: string; revokedAt: string | null; completionPercent: number }

export default function Certificates() {
  const q = useQuery({ queryKey: ['me', 'certificates'], queryFn: () => get<C[]>('/me/certificates') });
  return (
    <>
      <PageHeader title="Certificates" description="Certificates you have earned. Each one has a public verification link." />
      <QueryView q={q}>
        {(rows) =>
          rows.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {rows.map((c) => (
                <Card key={c.id} className="flex items-start gap-4 p-5">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700"><Award className="h-5 w-5" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.offeringTitle}</p>
                    <p className="text-xs text-muted">{c.courseCode} · Issued {fmtDate(c.issuedAt)} · {c.completionPercent}% complete</p>
                    <p className="mt-1 font-mono text-xs text-muted">{c.serial}</p>
                    <div className="mt-3 flex flex-wrap gap-3 text-sm">
                      {c.revokedAt ? <Badge tone="bad">Revoked</Badge> : (
                        <>
                          <a href={`/api/v1/certificates/${c.id}/pdf`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline"><Download className="h-4 w-4" aria-hidden />Download PDF</a>
                          <Link href={`/verify/${c.serial}`} className="font-medium text-muted hover:text-brand-600">Verification page</Link>
                        </>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card><EmptyState icon={Award} title="No certificates yet">Complete the required activities in a course to unlock its certificate.</EmptyState></Card>
          )
        }
      </QueryView>
    </>
  );
}
