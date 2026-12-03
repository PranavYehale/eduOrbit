'use client';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

const SIZES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
  '2xl': 'h-28 w-28 text-3xl',
};

export function Avatar({
  fileId,
  name,
  className,
  size = 'md',
}: {
  fileId?: string | null;
  name: string;
  className?: string;
  size?: keyof typeof SIZES;
}) {
  const [imgError, setImgError] = useState(false);
  const sizeClasses = SIZES[size] ?? SIZES.md;

  if (fileId && !imgError) {
    return (
      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-full border border-line bg-canvas shadow-xs',
          sizeClasses,
          className
        )}
      >
        <img
          src={`/api/v1/files/${fileId}/avatar`}
          alt={name}
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full bg-brand-600 font-bold text-white shadow-xs select-none',
        sizeClasses,
        className
      )}
      aria-label={name}
    >
      {initials(name)}
    </span>
  );
}

