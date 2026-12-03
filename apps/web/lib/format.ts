export const TZ = 'Asia/Kolkata';
const d = (v: string | Date | null | undefined) => (v ? new Date(v) : null);

export function fmtDate(v: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
  const x = d(v);
  return x ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...opts }).format(x) : '—';
}
export const fmtDateTime = (v: string | Date | null | undefined) => fmtDate(v, { dateStyle: 'medium', timeStyle: 'short' });
export const fmtTime = (v: string | Date | null | undefined) => fmtDate(v, { timeStyle: 'short' });

export function relative(v: string | Date | null | undefined, now = Date.now()) {
  const x = d(v);
  if (!x) return '—';
  const diff = x.getTime() - now;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
  if (abs < 3600_000) return rtf.format(Math.round(diff / 60_000), 'minute');
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3600_000), 'hour');
  if (abs < 30 * 86_400_000) return rtf.format(Math.round(diff / 86_400_000), 'day');
  return fmtDate(x);
}

export function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export const marks = (n: number | null | undefined) => (n == null ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));
export const initials = (name?: string | null) => (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');

/** Value for <input type="datetime-local"> in IST. */
export function toLocalInput(v: string | Date | null | undefined) {
  const x = d(v);
  if (!x) return '';
  const ist = new Date(x.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
}
/** Parses a datetime-local value entered in IST into an ISO string. */
export function fromLocalInput(v: string) {
  if (!v) return null;
  return new Date(`${v}:00+05:30`).toISOString();
}
