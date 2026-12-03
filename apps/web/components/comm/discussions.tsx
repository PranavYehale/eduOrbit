'use client';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Lock, MessagesSquare, Pin, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Badge, EmptyState, QueryView } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { get, post } from '@/lib/api';
import { relative } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { Offering, Page } from '@/lib/types';

interface T { id: string; offeringId: string; title: string; body: string; isPinned: boolean; isLocked: boolean; hiddenAt: string | null; lastActivityAt: string; createdAt: string; authorName: string; offeringTitle: string; replies: number; answered: boolean }

export function ThreadList({ offeringId }: { offeringId?: string }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ offeringId: offeringId ?? '', title: '', body: '' });
  const list = useQuery({ queryKey: ['threads', offeringId ?? 'all', q], queryFn: () => get<T[]>('/discussions', { offeringId, q: q || undefined }) });
  const mine = useQuery({ queryKey: ['offerings', 'mine-all'], enabled: !offeringId && open, queryFn: async () => { const [l, t] = await Promise.all([get<Page<Offering>>('/offerings', { scope: 'learning', pageSize: 100 }), get<Page<Offering>>('/offerings', { scope: 'teaching', pageSize: 100 }).catch(() => ({ items: [] as Offering[] }))]); return [...l.items.filter((x) => x.enrollmentStatus === 'ACTIVE'), ...t.items]; } });
  const create = useAction(() => post<{ id: string }>('/discussions', f), { success: 'Question posted', invalidate: [['threads']], onSuccess: (r) => router.push(`/discussions/${r.id}`) });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><Input aria-label="Search discussions" placeholder="Search discussions" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Button className="ml-auto" onClick={() => setOpen(true)}><Plus className="h-4 w-4" aria-hidden />Ask a question</Button>
      </div>
      <QueryView q={list}>
        {(rows) => rows.length ? (
          <Card>
            <ul className="divide-y divide-line">
              {rows.map((t) => (
                <li key={t.id}>
                  <Link href={`/discussions/${t.id}`} className="flex flex-wrap items-start gap-3 px-5 py-4 hover:bg-canvas">
                    <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${t.answered ? 'bg-ok-50 text-ok-600' : 'bg-brand-50 text-brand-600'}`}>{t.answered ? <CheckCircle2 className="h-4 w-4" aria-label="Answered" /> : <MessagesSquare className="h-4 w-4" aria-hidden />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t.title}</p>
                      <p className="text-xs text-muted">{t.authorName}{!offeringId && ` · ${t.offeringTitle}`} · active {relative(t.lastActivityAt)}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {t.isPinned && <Badge tone="warn" icon={Pin}>Pinned</Badge>}
                      {t.isLocked && <Badge icon={Lock}>Locked</Badge>}
                      {t.hiddenAt && <Badge tone="bad">Hidden</Badge>}
                      <span className="text-sm tabular-nums text-muted">{t.replies} repl{t.replies === 1 ? 'y' : 'ies'}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : <Card><EmptyState icon={MessagesSquare} title={q ? 'No discussions match' : 'No discussions yet'}>Ask a question — classmates and teachers can reply.</EmptyState></Card>}
      </QueryView>
      <Dialog open={open} onOpenChange={setOpen} title="Ask a question" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!f.offeringId || f.title.trim().length < 3 || !f.body.trim()} loading={create.isPending} onClick={() => create.mutate(undefined)}>Post question</Button></>}>
        <div className="space-y-4">
          {!offeringId && <Field label="Course" htmlFor="th-c"><Select id="th-c" value={f.offeringId} onChange={(e) => setF({ ...f, offeringId: e.target.value })}><option value="">Choose a course…</option>{mine.data?.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</Select></Field>}
          <Field label="Title" htmlFor="th-t" hint="Summarise your question in one line"><Input id="th-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Details" htmlFor="th-b"><Textarea id="th-b" rows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        </div>
      </Dialog>
    </>
  );
}
