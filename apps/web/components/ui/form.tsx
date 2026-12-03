'use client';
import { forwardRef, useId } from 'react';
import { cn } from '@/lib/cn';

const control = 'w-full rounded-lg border border-line-strong bg-white px-3 text-sm text-ink placeholder:text-muted/70 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:bg-canvas disabled:text-muted aria-[invalid=true]:border-bad-600';

export function Field({ label, hint, error, children, className, required, htmlFor }: { label: string; hint?: React.ReactNode; error?: string; children: React.ReactElement | React.ReactNode; className?: string; required?: boolean; htmlFor?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
        {required && <span className="text-bad-600" aria-hidden> *</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs font-medium text-bad-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input({ className, invalid, ...p }, ref) {
  return <input ref={ref} aria-invalid={invalid || undefined} className={cn(control, 'h-10', className)} {...p} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea({ className, invalid, ...p }, ref) {
  return <textarea ref={ref} aria-invalid={invalid || undefined} className={cn(control, 'min-h-[96px] py-2 leading-relaxed', className)} {...p} />;
});
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(function Select({ className, invalid, children, ...p }, ref) {
  return (
    <select ref={ref} aria-invalid={invalid || undefined} className={cn(control, 'h-10 pr-8', className)} {...p}>
      {children}
    </select>
  );
});

export const Checkbox = forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: React.ReactNode; description?: string }>(function Checkbox({ label, description, className, id, ...p }, ref) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <div className={cn('flex items-start gap-2.5', className)}>
      <input ref={ref} id={cid} type="checkbox" className="mt-0.5 h-4 w-4 rounded border-line-strong text-brand-600 accent-brand-600" {...p} />
      <label htmlFor={cid} className="text-sm leading-5">
        <span className="font-medium">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </label>
    </div>
  );
});
