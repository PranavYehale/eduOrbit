'use client';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, get } from './api';
import type { Me, Structure } from './types';

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => get<Me>('/auth/me'), staleTime: 60_000, retry: (n, e) => (e as ApiError).status !== 401 && n < 2 });
}
export const hasRole = (me: Me | undefined, ...roles: string[]) => !!me && roles.some((r) => me.roles.includes(r));
export const can = (me: Me | undefined, perm: string) => !!me && me.permissions.includes(perm);

export function useStructure() {
  return useQuery({ queryKey: ['structure'], queryFn: () => get<Structure>('/academic/structure'), staleTime: 300_000 });
}

/** Mutation with toast feedback and cache invalidation. */
export function useAction<TArgs, TRes>(fn: (a: TArgs) => Promise<TRes>, opts: { success?: string | ((r: TRes) => string); invalidate?: QueryKey[]; onSuccess?: (r: TRes) => void; silentError?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      await Promise.all((opts.invalidate ?? []).map((k) => qc.invalidateQueries({ queryKey: k })));
      opts.onSuccess?.(r);
    },
    onError: (e) => {
      if (!opts.silentError) toast.error((e as Error).message);
    },
  });
}

/** Applies API field errors to a react-hook-form instance. */
export function applyFieldErrors(e: unknown, setError: (name: never, err: { message: string }) => void) {
  const fe = (e as ApiError)?.fieldErrors;
  if (!fe) return false;
  for (const [k, v] of Object.entries(fe)) setError(k as never, { message: v });
  return true;
}
