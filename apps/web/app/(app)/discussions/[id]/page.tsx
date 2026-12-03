'use client';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, EyeOff, Flag, Lock, Pin, Trash2 } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Badge, Notice, QueryView } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { get, post } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDateTime, initials, relative } from '@/lib/format';
import { useAction } from '@/lib/hooks';

interface P { id: string; body: string; hidden: boolean; createdAt: string; authorName: string; authorIsStaff: boolean; isMine: boolean; accepted: boolean; reportCount?: number }
interface T { id: string; offeringId: string; offeringTitle: string; title: string; body: string; isPinned: boolean; isLocked: boolean; hiddenAt: string | null; createdAt: string; authorName: string; authorIsStaff: boolean; canModerate: boolean; posts: P[] }

/** Renders user text safely (React escapes HTML) and turns bare URLs into nofollow links. */
function SafeText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g);
  return <p className="prose-plain text-sm">{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-brand-600 underline">{p}</a> : p))}</p>;
}

export default function Thread() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['thread', id], queryFn: () => get<T>(`/discussions/${id}`) });
  const [reply, setReply] = useState('');
  const send = useAction(() => post(`/discussions/${id}/posts`, { body: reply }), { success: 'Reply posted', invalidate: [['thread', id], ['threads']], onSuccess: () => setReply('') });
  const mod = useAction((action: string) => post(`/discussions/${id}/moderate`, { action }), { success: 'Updated', invalidate: [['thread', id], ['threads']] });
  const accept = useAction((postId: string | null) => post(`/discussions/${id}/accept`, { postId }), { success: 'Answer marked', invalidate: [['thread', id], ['threads']] });
  const postAct = useAction(({ pid, action }: { pid: string; action: string }) => post(`/discussion-posts/${pid}/${action}`), { success: (_) => 'Done', invalidate: [['thread', id]] });
  return (
    <QueryView q={q}>
      {(t) => (
        <>
          <PageHeader
            crumbs={[{ label: t.offeringTitle, href: `/courses/${t.offeringId}/discussions` }, { label: 'Discussion' }]}
            title={t.title}
            meta={<>{t.isPinned && <Badge tone="warn" icon={Pin}>Pinned</Badge>}{t.isLocked && <Badge icon={Lock}>Locked</Badge>}{t.hiddenAt && <Badge tone="bad">Hidden from students</Badge>}</>}
            actions={t.canModerate ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => mod.mutate(t.isPinned ? 'unpin' : 'pin')}><Pin className="h-4 w-4" aria-hidden />{t.isPinned ? 'Unpin' : 'Pin'}</Button>
                <Button size="sm" variant="secondary" onClick={() => mod.mutate(t.isLocked ? 'unlock' : 'lock')}><Lock className="h-4 w-4" aria-hidden />{t.isLocked ? 'Unlock' : 'Lock'}</Button>
                <Button size="sm" variant="secondary" onClick={() => mod.mutate(t.hiddenAt ? 'unhide' : 'hide')}><EyeOff className="h-4 w-4" aria-hidden />{t.hiddenAt ? 'Unhide' : 'Hide'}</Button>
              </>
            ) : <Button size="sm" variant="ghost" onClick={() => post(`/discussions/${id}/report`).then(() => alert('Reported to course staff'))}><Flag className="h-4 w-4" aria-hidden />Report</Button>}
          />
          <div className="max-w-3xl space-y-4">
            <Card className="p-5">
              <Author name={t.authorName} staff={t.authorIsStaff} at={t.createdAt} />
              <div className="mt-3"><SafeText text={t.body} /></div>
            </Card>
            <h2 className="pt-2 text-sm font-semibold text-muted">{t.posts.length} repl{t.posts.length === 1 ? 'y' : 'ies'}</h2>
            {t.posts.map((p) => (
              <Card key={p.id} className={cn('p-5', p.accepted && 'border-ok-600/40 bg-ok-50/40')}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Author name={p.authorName} staff={p.authorIsStaff} at={p.createdAt} />
                  <div className="flex items-center gap-1">
                    {p.accepted && <Badge tone="ok" icon={CheckCircle2}>Accepted answer</Badge>}
                    {p.hidden && <Badge tone="bad">Hidden</Badge>}
                    {!!p.reportCount && <Badge tone="warn">{p.reportCount} report{p.reportCount > 1 ? 's' : ''}</Badge>}
                  </div>
                </div>
                <div className="mt-3"><SafeText text={p.body} /></div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {t.canModerate && !p.hidden && <Button size="sm" variant="ghost" onClick={() => accept.mutate(p.accepted ? null : p.id)}><CheckCircle2 className="h-4 w-4" aria-hidden />{p.accepted ? 'Unmark answer' : 'Mark as answer'}</Button>}
                  {t.canModerate && <Button size="sm" variant="ghost" onClick={() => postAct.mutate({ pid: p.id, action: p.hidden ? 'unhide' : 'hide' })}><EyeOff className="h-4 w-4" aria-hidden />{p.hidden ? 'Unhide' : 'Hide'}</Button>}
                  {!t.canModerate && !p.isMine && <Button size="sm" variant="ghost" onClick={() => postAct.mutate({ pid: p.id, action: 'report' })}><Flag className="h-4 w-4" aria-hidden />Report</Button>}
                  {p.isMine && !p.hidden && Date.now() - +new Date(p.createdAt) < 15 * 60_000 && <Button size="sm" variant="ghost" onClick={() => postAct.mutate({ pid: p.id, action: 'delete' })}><Trash2 className="h-4 w-4" aria-hidden />Delete</Button>}
                </div>
              </Card>
            ))}
            {t.isLocked && !t.canModerate ? <Notice tone="neutral">This thread is locked. New replies are closed.</Notice> : (
              <Card>
                <CardBody className="space-y-3">
                  <label htmlFor="reply" className="text-sm font-semibold">Your reply</label>
                  <Textarea id="reply" rows={4} value={reply} onChange={(e) => setReply(e.target.value)} />
                  <Button disabled={!reply.trim()} loading={send.isPending} onClick={() => send.mutate(undefined)}>Post reply</Button>
                </CardBody>
              </Card>
            )}
          </div>
        </>
      )}
    </QueryView>
  );
}

function Author({ name, staff, at }: { name: string; staff: boolean; at: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className={cn('grid h-9 w-9 place-items-center rounded-full text-xs font-bold', staff ? 'bg-ink text-white' : 'bg-brand-100 text-brand-700')}>{initials(name)}</span>
      <div><p className="text-sm font-semibold">{name} {staff && <Badge tone="brand" className="ml-1">Staff</Badge>}</p><p className="text-xs text-muted" title={fmtDateTime(at)}>{relative(at)}</p></div>
    </div>
  );
}
