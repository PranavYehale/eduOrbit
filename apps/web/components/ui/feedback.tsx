'use client';
import { AlertTriangle, CheckCircle2, Circle, Clock, FileEdit, Loader2, RotateCcw, Send, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './button';

const tones = {
  neutral: 'bg-canvas text-muted border-line',
  brand: 'bg-brand-50 text-brand-700 border-brand-100',
  ok: 'bg-ok-50 text-ok-600 border-emerald-100',
  bad: 'bg-bad-50 text-bad-600 border-red-100',
  warn: 'bg-amber-50 text-amber-700 border-amber-100',
  info: 'bg-info-50 text-info-600 border-blue-100',
  violet: 'bg-violet-50 text-violet-600 border-violet-50',
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = 'neutral', children, icon: Icon, className }: { tone?: Tone; children: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium', tones[tone], className)}>
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
      {children}
    </span>
  );
}

const SUB: Record<string, { label: string; tone: Tone; icon: React.ComponentType<{ className?: string }> }> = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral', icon: Circle },
  DRAFT: { label: 'Draft saved', tone: 'neutral', icon: FileEdit },
  SUBMITTED: { label: 'Submitted', tone: 'info', icon: Send },
  SUBMITTED_LATE: { label: 'Submitted late', tone: 'warn', icon: Clock },
  UNDER_EVALUATION: { label: 'Under evaluation', tone: 'violet', icon: Loader2 },
  RETURNED: { label: 'Returned for revision', tone: 'warn', icon: RotateCcw },
  RESUBMITTED: { label: 'Resubmitted', tone: 'info', icon: Send },
  EVALUATED: { label: 'Evaluated', tone: 'brand', icon: CheckCircle2 },
  PUBLISHED: { label: 'Marks published', tone: 'ok', icon: CheckCircle2 },
};
export function SubmissionBadge({ status }: { status: string }) {
  const s = SUB[status] ?? { label: status, tone: 'neutral' as Tone, icon: Circle };
  return <Badge tone={s.tone} icon={s.icon}>{s.label}</Badge>;
}
const EVAL: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'brand' },
  APPROVED: { label: 'Approved', tone: 'ok' },
  REJECTED: { label: 'Sent back', tone: 'bad' },
  PUBLISHED: { label: 'Published', tone: 'ok' },
};
export const EvalBadge = ({ status }: { status: string | null }) => (status ? <Badge tone={EVAL[status]?.tone ?? 'neutral'}>{EVAL[status]?.label ?? status}</Badge> : <span className="text-xs text-muted">Not evaluated</span>);
const PUB: Record<string, Tone> = { DRAFT: 'neutral', PUBLISHED: 'ok', CLOSED: 'warn', ARCHIVED: 'neutral', SCHEDULED: 'info', CANCELLED: 'bad', COMPLETED: 'ok' };
export const StateBadge = ({ status }: { status: string }) => <Badge tone={PUB[status] ?? 'neutral'}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('animate-pulse rounded-md bg-line/70', className)} />;
export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon = Circle, title, children, action }: { icon?: React.ComponentType<{ className?: string }>; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-600">
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-md text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong.';
  const status = (error as { status?: number })?.status;
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-bad-50 text-bad-600">
        {status === 403 || status === 404 ? <XCircle className="h-6 w-6" aria-hidden /> : <AlertTriangle className="h-6 w-6" aria-hidden />}
      </span>
      <p className="font-semibold">{status === 404 ? 'Not found' : status === 403 ? 'Access denied' : 'Could not load this'}</p>
      <p className="mt-1 max-w-md text-sm text-muted">{msg}</p>
      {retry && status !== 403 && status !== 404 && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Renders loading / error / content for a TanStack query. */
export function QueryView<T>({ q, children, loading }: { q: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown }; children: (data: T) => React.ReactNode; loading?: React.ReactNode }) {
  if (q.isLoading) return <>{loading ?? <LoadingBlock />}</>;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (q.data === undefined) return null;
  return <>{children(q.data)}</>;
}

export function Notice({ tone = 'info', title, children, className }: { tone?: Tone; title?: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-lg border px-4 py-3 text-sm', tones[tone], className)} role={tone === 'bad' ? 'alert' : 'status'}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title && 'mt-0.5', 'text-ink/80')}>{children}</div>}
    </div>
  );
}
