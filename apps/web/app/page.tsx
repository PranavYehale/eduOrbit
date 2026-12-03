'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useMe } from '@/lib/hooks';

export default function Home() {
  const me = useMe();
  const router = useRouter();
  useEffect(() => {
    if (me.data) router.replace(me.data.landing);
    else if (me.error) router.replace('/login');
  }, [me.data, me.error, router]);
  return null;
}
