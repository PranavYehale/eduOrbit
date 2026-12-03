'use client';
/**
 * Single-series vertical bar chart in plain HTML/CSS (one hue, so no legend; the title names the series).
 * Bars are anchored to the baseline with 4px rounded data-ends, a 2px gap between bars,
 * recessive axis text, and a hover/focus tooltip. A visually-hidden table is the accessible view.
 */
export function Bars({ data, label, valueLabel = 'Count', height = 160 }: { data: { label: string; value: number }[]; label: string; valueLabel?: string; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure>
      <div className="flex items-end gap-[2px] border-b border-line" style={{ height }} aria-hidden>
        {data.map((d) => (
          <div key={d.label} className="group relative flex h-full flex-1 flex-col justify-end" tabIndex={-1}>
            <div className="w-full rounded-t-[4px] bg-brand-600 transition-colors group-hover:bg-violet-500" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 2 : 0 }} />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-white shadow-pop group-hover:block">
              {d.label}: {d.value}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-muted" aria-hidden>
        {data.map((d) => <span key={d.label} className="flex-1 truncate text-center">{d.label}</span>)}
      </div>
      <figcaption className="sr-only">{label}</figcaption>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead><tr><th>Range</th><th>{valueLabel}</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td>{d.value}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
