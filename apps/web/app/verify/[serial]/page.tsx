'use client';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, ShieldX } from 'lucide-react';
import { useParams } from 'next/navigation';
import { LoadingBlock } from '@/components/ui/feedback';
import { Logo } from '@/components/ui/orbit';
import { get } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { fmtDate } from '@/lib/format';

interface V { valid: boolean; revoked?: boolean; serial: string; holder?: string; course?: string; offering?: string; institution?: string; term?: string; issuedAt?: string }

export default function VerifyPage() {
  const { serial } = useParams<{ serial: string }>();
  const q = useQuery({ queryKey: ['verify', serial], queryFn: () => get<V>(`/public/certificates/${encodeURIComponent(serial)}`) });
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="mb-8 flex items-center gap-2.5"><Logo /><span className="text-lg font-bold">{BRAND.name}</span></div>
      <h1 className="text-2xl font-bold">Certificate verification</h1>
      <div className="mt-6 rounded-xl border border-line bg-white p-6">
        {q.isLoading ? <LoadingBlock rows={2} /> : q.data?.valid ? (
          <>
            <p className="flex items-center gap-2 font-semibold text-ok-600"><BadgeCheck className="h-5 w-5" /> Valid certificate</p>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Awarded to</dt><dd className="font-semibold">{q.data.holder}</dd>
              <dt className="text-muted">Course</dt><dd>{q.data.course}</dd>
              <dt className="text-muted">Offering</dt><dd>{q.data.offering}</dd>
              <dt className="text-muted">Term</dt><dd>{q.data.term}</dd>
              <dt className="text-muted">Institution</dt><dd>{q.data.institution}</dd>
              <dt className="text-muted">Issued</dt><dd>{fmtDate(q.data.issuedAt)}</dd>
              <dt className="text-muted">ID</dt><dd className="font-mono text-xs">{q.data.serial}</dd>
            </dl>
          </>
        ) : (
          <p className="flex items-center gap-2 font-semibold text-bad-600"><ShieldX className="h-5 w-5" /> {q.data?.revoked ? 'This certificate has been revoked.' : 'No certificate found with this ID.'}</p>
        )}
      </div>
    </main>
  );
}
