'use client';
import { createContext, useContext } from 'react';
import type { OfferingDetail } from '@/lib/types';

export const OfferingContext = createContext<OfferingDetail | null>(null);
export function useOffering() {
  const o = useContext(OfferingContext);
  if (!o) throw new Error('useOffering outside course layout');
  return o;
}
