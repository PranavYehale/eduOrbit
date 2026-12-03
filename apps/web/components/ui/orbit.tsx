import { cn } from '@/lib/cn';

/** Official EduOrbit logo. Supports full banner or compact square icon. */
export function Logo({
  className,
  mono,
  variant,
  alt = 'EduOrbit',
}: {
  className?: string;
  mono?: boolean;
  variant?: 'full' | 'icon';
  alt?: string;
}) {
  const isIcon = variant === 'icon' || (!variant && className && /\bw-\d+\b/.test(className) && !className.includes('w-auto'));
  const src = isIcon ? '/logo-icon.png' : '/logo-transparent.png';

  return (
    <img
      src={src}
      alt={alt}
      className={cn(isIcon ? 'h-8 w-8 object-contain rounded-lg shrink-0' : 'h-8 w-auto object-contain shrink-0', className)}
    />
  );
}

/**
 * Orbit progress: the ring fills clockwise and the amber "satellite" sits at the leading edge.
 * Always paired with a text percentage so progress never relies on colour alone.
 */
export function OrbitProgress({ value, size = 56, stroke = 5, label, className, dark }: { value: number | null | undefined; size?: number; stroke?: number; label?: string; className?: string; dark?: boolean }) {
  const v = value == null ? null : Math.max(0, Math.min(100, value));
  const r = (size - stroke * 2) / 2;
  const c = 2 * Math.PI * r;
  const angle = ((v ?? 0) / 100) * 2 * Math.PI - Math.PI / 2;
  const sx = size / 2 + r * Math.cos(angle);
  const sy = size / 2 + r * Math.sin(angle);
  return (
    <div className={cn('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }} role="img" aria-label={label ?? (v == null ? 'No required activities yet' : `${v}% complete`)}>
      <svg width={size} height={size} className="absolute inset-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? 'rgba(255,255,255,0.18)' : '#E4E6EF'} strokeWidth={stroke} />
        {v != null && v > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? '#C7CBFE' : '#3730A3'} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        )}
        {v != null && <circle cx={sx} cy={sy} r={stroke * 0.95} fill="#F59E0B" stroke={dark ? '#1E1B4B' : '#fff'} strokeWidth={1.5} />}
      </svg>
      <span className={cn('relative font-bold tabular-nums', size >= 64 ? 'text-sm' : 'text-[11px]', dark ? 'text-white' : 'text-ink')}>{v == null ? '—' : `${v}%`}</span>
    </div>
  );
}

/** Linear meter for tables (done / total). */
export function Meter({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex min-w-[96px] items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-12 text-right text-xs tabular-nums text-muted">{total ? `${done}/${total}` : '—'}</span>
    </div>
  );
}
