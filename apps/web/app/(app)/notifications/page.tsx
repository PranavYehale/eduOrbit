'use client';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, QueryView } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { Segmented } from '@/components/ui/tabs';
import { Pagination } from '@/components/ui/table';
import { get, post } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDateTime, relative } from '@/lib/format';
import { useAction } from '@/lib/hooks';

interface N { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }
export default function Notifications() {
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState<'all' | 'unread'>('all');
  const q = useQuery({ queryKey: ['notifications', page, unread], queryFn: () => get<{ items: N[]; total: number; page: number; pageSize: number; unread: number }>('/notifications', { page, pageSize: 20, unread: unread === 'unread' ? 'true' : undefined }) });
  const read = useAction((ids: string[] | 'all') => post('/notifications/read', { ids }), { invalidate: [['notifications']] });
  return (
    <>
      <PageHeader title="Notifications" actions={<Button variant="secondary" onClick={() => read.mutate('all')}>Mark all as read</Button>} />
      <div className="mb-4"><Segmented label="Show" value={unread} onChange={(v) => { setUnread(v); setPage(1); }} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: q.data?.unread }]} /></div>
      <QueryView q={q}>
        {(d) => d.items.length ? (
          <Card>
            <ul className="divide-y divide-line">
              {d.items.map((n) => (
                <li key={n.id} className={cn(!n.readAt && 'bg-brand-50/40')}>
                  <Link href={n.link ?? '#'} onClick={() => !n.readAt && read.mutate([n.id])} className="flex gap-3 px-5 py-3.5 hover:bg-canvas">
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-line' : 'bg-amber-500')} aria-label={n.readAt ? 'Read' : 'Unread'} />
                    <span className="min-w-0 flex-1"><span className="block font-medium">{n.title}</span>{n.body && <span className="block text-sm text-muted">{n.body}</span>}</span>
                    <time className="shrink-0 text-xs text-muted" title={fmtDateTime(n.createdAt)}>{relative(n.createdAt)}</time>
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
          </Card>
        ) : <Card><EmptyState icon={Bell} title="No notifications">You’ll be notified about new assignments, published marks, deadlines and announcements.</EmptyState></Card>}
      </QueryView>
    </>
  );
}
