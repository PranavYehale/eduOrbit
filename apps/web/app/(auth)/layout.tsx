import { Logo } from '@/components/ui/orbit';
import { BRAND } from '@/lib/brand';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="flex items-center gap-3">
          <Logo className="h-11 w-auto max-w-[220px]" variant="full" />
        </div>
        <OrbitArt />
        <div className="relative max-w-md">
          <p className="text-3xl font-bold leading-tight">{BRAND.tagline}</p>
          <p className="mt-3 text-sm leading-relaxed text-brand-200">Courses, assignments, evaluation and internal marks for your college — in one place for students, faculty and administrators.</p>
        </div>
      </aside>
      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo className="h-9 w-auto max-w-[180px]" variant="full" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

/** Decorative concentric orbits, each satellite a part of campus life. */
function OrbitArt() {
  const rings = [
    { rx: 250, ry: 92, rot: -18, sat: 0.12, label: 'Courses' },
    { rx: 190, ry: 70, rot: -18, sat: 0.62, label: 'Assignments' },
    { rx: 128, ry: 48, rot: -18, sat: 0.3, label: 'Results' },
  ];
  return (
    <svg viewBox="-330 -150 700 300" className="pointer-events-none absolute left-1/2 top-[44%] w-[96%] -translate-x-1/2 -translate-y-1/2 opacity-90" aria-hidden>
      {rings.map((r) => {
        const t = r.sat * 2 * Math.PI;
        const x0 = r.rx * Math.cos(t);
        const y0 = r.ry * Math.sin(t);
        const rad = (r.rot * Math.PI) / 180;
        const x = x0 * Math.cos(rad) - y0 * Math.sin(rad);
        const y = x0 * Math.sin(rad) + y0 * Math.cos(rad);
        return (
          <g key={r.label}>
            <ellipse rx={r.rx} ry={r.ry} fill="none" stroke="#3B3687" strokeWidth="1.5" transform={`rotate(${r.rot})`} />
            <circle cx={x} cy={y} r="7" fill="#F59E0B" />
            <text x={x + 14} y={y + 5} fill="#C7CBFE" fontSize="15" fontFamily="inherit">{r.label}</text>
          </g>
        );
      })}
      <circle r="34" fill="#7C3AED" />
      <circle r="34" fill="none" stroke="#A78BFA" strokeWidth="1" opacity="0.6" />
    </svg>
  );
}
