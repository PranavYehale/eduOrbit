import Link from 'next/link';
import { OrbitProgress } from '@/components/ui/orbit';
import { Badge } from '@/components/ui/feedback';
import type { Offering } from '@/lib/types';

/** Deterministic orbit artwork per course so cards are recognisable without uploaded images. */
export function CourseArt({ seed, className, banner }: { seed: string; className?: string; banner?: boolean }) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const rot = (h % 50) - 25;
  const r1 = 60 + (h % 30);
  const sat = ((h >> 5) % 100) / 100;
  const t = sat * Math.PI * 2;
  return (
    <svg viewBox="0 0 320 120" preserveAspectRatio={banner ? 'xMaxYMid meet' : 'xMidYMid slice'} className={className} aria-hidden>
      {!banner && <rect width="320" height="120" fill="#1E1B4B" />}
      <g transform={`translate(${220 + (h % 40)} 60) rotate(${rot})`}>
        <ellipse rx={r1 + 40} ry={(r1 + 40) / 2.6} fill="none" stroke="#2E2A6B" strokeWidth="1.5" />
        <ellipse rx={r1} ry={r1 / 2.6} fill="none" stroke="#3B3687" strokeWidth="1.5" />
        <circle r={banner ? 9 : 14} fill="#7C3AED" />
        <circle cx={r1 * Math.cos(t)} cy={(r1 / 2.6) * Math.sin(t)} r="5" fill="#F59E0B" />
      </g>
    </svg>
  );
}

export function CourseCard({ o, href, showProgress, footer }: { o: Offering; href: string; showProgress?: boolean; footer?: React.ReactNode }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-line bg-white transition-shadow hover:shadow-pop">
      <Link href={href} className="relative block focus-visible:ring-inset">
        <CourseArt seed={o.course.code + o.id} className="h-24 w-full" />
        <div className="absolute inset-0 flex items-start justify-between p-4">
          <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-white backdrop-blur">{o.course.code}</span>
          {showProgress && <OrbitProgress value={o.progress?.percent ?? null} size={52} dark />}
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-semibold leading-snug">
          <Link href={href} className="hover:text-brand-600">{o.title}</Link>
        </h3>
        <p className="mt-0.5 text-xs text-muted">{o.course.title}</p>
        {o.instructors && o.instructors.length > 0 && <p className="mt-2 text-xs text-muted">{o.instructors.map((i) => i.name).join(', ')}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
          {o.status !== 'PUBLISHED' && <Badge tone={o.status === 'DRAFT' ? 'warn' : 'neutral'}>{o.status === 'DRAFT' ? 'Draft' : 'Archived'}</Badge>}
          {o.enrollmentStatus === 'PENDING' && <Badge tone="warn">Awaiting approval</Badge>}
          {o.enrollmentStatus === 'COMPLETED' && <Badge tone="ok">Completed</Badge>}
          <span className="text-xs text-muted">{o.semester.name}</span>
          {footer}
        </div>
      </div>
    </article>
  );
}
