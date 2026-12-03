'use client';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Badge, EmptyState, QueryView } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { ApiError, del, get, patch, post } from '@/lib/api';
import { fmtDateTime, fromLocalInput, relative, toLocalInput } from '@/lib/format';
import { useAction } from '@/lib/hooks';

interface A { id: string; offeringId: string | null; title: string; body: string; audience: string; isPinned: boolean; status: string; publishedAt: string | null; expiresAt: string | null; createdAt: string; authorName: string; offeringTitle: string | null; canEdit: boolean }
interface Draft { id?: string; title: string; body: string; audience: string; isPinned: boolean; publish: boolean; expiresAt: string | null }

export function Announcements({ offeringId, canPost, institution }: { offeringId?: string; canPost: boolean; institution?: boolean }) {
  const key = ['announcements', offeringId ?? 'all'];
  const q = useQuery({ queryKey: key, queryFn: () => get<A[]>('/announcements', { offeringId, limit: 100 }) });
  const [d, setD] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const confirm = useConfirm();
  const save = useAction(async () => {
    const body = { offeringId: offeringId ?? null, title: d!.title, body: d!.body, audience: offeringId ? 'COURSE' : d!.audience, isPinned: d!.isPinned, publish: d!.publish, expiresAt: d!.expiresAt };
    try {
      return d!.id ? await patch(`/announcements/${d!.id}`, body) : await post('/announcements', body);
    } catch (e) {
      setErrors((e as ApiError).fieldErrors ?? {});
      throw e;
    }
  }, { success: 'Announcement saved', invalidate: [['announcements'], ['dashboard']], onSuccess: () => setD(null) });
  const remove = useAction((id: string) => del(`/announcements/${id}`), { success: 'Announcement deleted', invalidate: [['announcements']] });
  return (
    <>
      {confirm.node}
      {canPost && <div className="mb-4 flex justify-end"><Button onClick={() => { setErrors({}); setD({ title: '', body: '', audience: 'ALL', isPinned: false, publish: true, expiresAt: null }); }}><Plus className="h-4 w-4" aria-hidden />{institution ? 'New announcement' : 'Post announcement'}</Button></div>}
      <QueryView q={q}>
        {(rows) => rows.length ? (
          <ul className="space-y-3">
            {rows.map((a) => (
              <li key={a.id}>
                <Card as="article" className="p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700"><Megaphone className="h-4 w-4" aria-hidden /></span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold">{a.title}</h3>
                      <p className="text-xs text-muted">{a.authorName} · {a.offeringTitle ?? (a.audience === 'ALL' ? 'Everyone' : a.audience === 'STUDENTS' ? 'All students' : 'All staff')} · <time title={fmtDateTime(a.publishedAt ?? a.createdAt)}>{relative(a.publishedAt ?? a.createdAt)}</time></p>
                    </div>
                    <div className="flex items-center gap-1">
                      {a.isPinned && <Badge tone="warn" icon={Pin}>Pinned</Badge>}
                      {a.status === 'DRAFT' && <Badge>Draft</Badge>}
                      {a.canEdit && canPost && (
                        <>
                          <Button size="icon" variant="ghost" aria-label="Edit announcement" onClick={() => setD({ id: a.id, title: a.title, body: a.body, audience: a.audience, isPinned: a.isPinned, publish: a.status === 'PUBLISHED', expiresAt: a.expiresAt })}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Delete announcement" onClick={async () => (await confirm.ask({ title: 'Delete this announcement?', confirm: 'Delete', danger: true })) && remove.mutate(a.id)}><Trash2 className="h-4 w-4 text-bad-600" /></Button>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="prose-plain mt-3 text-sm">{a.body}</p>
                  {a.expiresAt && <p className="mt-2 text-xs text-muted">Visible until {fmtDateTime(a.expiresAt)}</p>}
                </Card>
              </li>
            ))}
          </ul>
        ) : <Card><EmptyState icon={Megaphone} title="No announcements">{canPost ? 'Post one to notify students instantly.' : 'Notices from your teachers and college will appear here.'}</EmptyState></Card>}
      </QueryView>
      <Dialog open={!!d} onOpenChange={(v) => !v && setD(null)} title={d?.id ? 'Edit announcement' : 'New announcement'} description={d?.publish ? 'Recipients are notified when it is published.' : undefined} footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button disabled={!d?.title.trim() || !d?.body.trim()} loading={save.isPending} onClick={() => save.mutate(undefined)}>{d?.publish ? 'Publish' : 'Save draft'}</Button></>}>
        {d && (
          <div className="space-y-4">
            <Field label="Title" htmlFor="an-t" error={errors.title}><Input id="an-t" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field>
            <Field label="Message" htmlFor="an-b" error={errors.body}><Textarea id="an-b" rows={6} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} /></Field>
            {!offeringId && <Field label="Audience" htmlFor="an-a"><Select id="an-a" value={d.audience} onChange={(e) => setD({ ...d, audience: e.target.value })}><option value="ALL">Everyone</option><option value="STUDENTS">All students</option><option value="FACULTY">All staff</option></Select></Field>}
            <Field label="Hide after (IST)" htmlFor="an-x" hint="Optional"><Input id="an-x" type="datetime-local" value={toLocalInput(d.expiresAt)} onChange={(e) => setD({ ...d, expiresAt: fromLocalInput(e.target.value) })} /></Field>
            <div className="flex flex-wrap gap-6"><Checkbox label="Pin to top" checked={d.isPinned} onChange={(e) => setD({ ...d, isPinned: e.target.checked })} /><Checkbox label="Publish now" checked={d.publish} onChange={(e) => setD({ ...d, publish: e.target.checked })} /></div>
          </div>
        )}
      </Dialog>
    </>
  );
}
