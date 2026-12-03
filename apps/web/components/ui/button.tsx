'use client';
import Link from 'next/link';
import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

const variants = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/50',
  secondary: 'bg-white text-ink border border-line-strong hover:bg-canvas disabled:text-muted',
  ghost: 'text-ink hover:bg-brand-50 disabled:text-muted',
  danger: 'bg-bad-600 text-white hover:bg-red-800 disabled:opacity-60',
  accent: 'bg-amber-500 text-ink hover:bg-amber-400 disabled:opacity-60',
} as const;
const sizes = { sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-10 px-4 text-sm gap-2', icon: 'h-9 w-9 justify-center' } as const;

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; size?: keyof typeof sizes; loading?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn('inline-flex shrink-0 items-center rounded-lg font-semibold transition-colors disabled:cursor-not-allowed', variants[variant], sizes[size], className)}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function ButtonLink({ href, variant = 'primary', size = 'md', className, children, ...rest }: React.ComponentProps<typeof Link> & { variant?: keyof typeof variants; size?: keyof typeof sizes }) {
  return (
    <Link href={href} className={cn('inline-flex shrink-0 items-center rounded-lg font-semibold transition-colors', variants[variant], sizes[size], className)} {...rest}>
      {children}
    </Link>
  );
}
