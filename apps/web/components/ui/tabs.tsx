'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';

export interface TabItem {
  href: string;
  label: string;
  exact?: boolean;
  count?: number;
}
/** Link-based tabs. On small screens they collapse into a native select (no off-screen scrolling tabs). */
export function TabNav({ items, label }: { items: TabItem[]; label: string }) {
  const path = usePathname();
  const router = useRouter();
  const isActive = (t: TabItem) => (t.exact ? path === t.href : path === t.href || path.startsWith(`${t.href}/`));
  const active = [...items].sort((a, b) => b.href.length - a.href.length).find(isActive) ?? items[0];
  return (
    <div className="mb-6">
      <label className="sr-only" htmlFor="tabnav-select">{label}</label>
      <select id="tabnav-select" className="h-10 w-full rounded-lg border border-line-strong bg-white px-3 text-sm font-medium md:hidden" value={active?.href} onChange={(e) => router.push(e.target.value)}>
        {items.map((t) => (
          <option key={t.href} value={t.href}>
            {t.label}
          </option>
        ))}
      </select>
      <nav aria-label={label} className="hidden border-b border-line md:block">
        <ul className="-mb-px flex flex-wrap gap-x-1">
          {items.map((t) => {
            const on = t === active;
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={on ? 'page' : undefined}
                  className={cn('inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors', on ? 'border-brand-600 text-brand-700' : 'border-transparent text-muted hover:text-ink')}
                >
                  {t.label}
                  {t.count != null && t.count > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-2xs font-bold text-amber-700">{t.count}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/** Button-group filter for in-page segments. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-white p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('rounded-md px-2.5 py-1 text-xs font-semibold transition-colors', value === o.value ? 'bg-brand-600 text-white' : 'text-muted hover:bg-canvas hover:text-ink')}
        >
          {o.label}
          {o.count != null && <span className="ml-1 tabular-nums opacity-80">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
