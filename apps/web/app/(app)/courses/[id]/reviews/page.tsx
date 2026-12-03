'use client';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOffering } from '@/components/course/context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge, EmptyState, QueryView } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/form';
import { get, patch, put } from '@/lib/api';
import { cn } from '@/lib/cn';
import { relative } from '@/lib/format';
import { useAction } from '@/lib/hooks';

interface R { aggregate: { average: number | null; count: number; note?: string }; reviews: { id: string; rating: number; title: string; body: string | null; status: string; createdAt: string; author: string; isMine: boolean }[]; mine: { rating: number; title: string; body: string | null } | null; canReview: boolean; canModerate: boolean }

function Stars({ value, onChange, size = 'h-5 w-5' }: { value: number; onChange?: (v: number) => void; size?: string }) {
  const [hover, setHover] = useState(0);
  if (!onChange) return <span className="inline-flex" aria-label={`${value} out of 5 stars`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn(size, i <= value ? 'fill-amber-500 text-amber-500' : 'text-line-strong')} aria-hidden />)}</span>;
  return (
    <div role="radiogroup" aria-label="Rating" className="inline-flex gap-1" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`} onMouseEnter={() => setHover(i)} onClick={() => onChange(i)} className="rounded p-0.5">
          <Star className={cn('h-7 w-7 transition-colors', i <= (hover || value) ? 'fill-amber-500 text-amber-500' : 'text-line-strong')} aria-hidden />
        </button>
      ))}
    </div>
  );
}

export default function Reviews() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['reviews', o.id], queryFn: () => get<R>(`/offerings/${o.id}/reviews`) });
  const [f, setF] = useState({ rating: 0, title: '', body: '' });
  useEffect(() => { if (q.data?.mine) setF({ rating: q.data.mine.rating, title: q.data.mine.title, body: q.data.mine.body ?? '' }); }, [q.data?.mine]);
  const save = useAction(() => put(`/offerings/${o.id}/reviews/me`, { rating: f.rating, title: f.title, body: f.body || null }), { success: 'Review saved', invalidate: [['reviews', o.id]] });
  const mod = useAction(({ id, status }: { id: string; status: string }) => patch(`/reviews/${id}`, { status }), { success: 'Review updated', invalidate: [['reviews', o.id]] });
  return (
    <QueryView q={q}>
      {(r) => (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {r.canReview && (
              <Card>
                <CardHeader title={r.mine ? 'Your review' : 'Rate this course'} description="Shared with your classmates by first name and initial. You can edit it any time." />
                <CardBody className="space-y-4">
                  <Stars value={f.rating} onChange={(v) => setF({ ...f, rating: v })} />
                  <Field label="Title" htmlFor="rv-title"><Input id="rv-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
                  <Field label="What did you think of this course?" htmlFor="rv-body"><Textarea id="rv-body" rows={4} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
                  <Button disabled={!f.rating || f.title.trim().length < 2} loading={save.isPending} onClick={() => save.mutate(undefined)}>{r.mine ? 'Update review' : 'Save review'}</Button>
                </CardBody>
              </Card>
            )}
            <Card>
              <CardHeader title="Reviews" />
              {r.reviews.length ? (
                <ul className="divide-y divide-line">
                  {r.reviews.map((v) => (
                    <li key={v.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2"><Stars value={v.rating} size="h-4 w-4" /><span className="font-semibold">{v.title}</span>{v.status === 'HIDDEN' && <Badge tone="bad">Hidden</Badge>}{v.isMine && <Badge tone="brand">You</Badge>}</div>
                      {v.body && <p className="prose-plain mt-1 text-sm">{v.body}</p>}
                      <p className="mt-1 text-xs text-muted">{v.author} · {relative(v.createdAt)}</p>
                      {r.canModerate && <Button size="sm" variant="ghost" className="mt-1" onClick={() => mod.mutate({ id: v.id, status: v.status === 'HIDDEN' ? 'VISIBLE' : 'HIDDEN' })}>{v.status === 'HIDDEN' ? 'Show' : 'Hide'}</Button>}
                    </li>
                  ))}
                </ul>
              ) : <EmptyState icon={Star} title="No reviews yet" />}
            </Card>
          </div>
          <Card className="h-fit">
            <CardBody className="text-center">
              {r.aggregate.average != null ? (<><p className="text-4xl font-bold">{r.aggregate.average}</p><Stars value={Math.round(r.aggregate.average)} /><p className="mt-1 text-sm text-muted">{r.aggregate.count} reviews</p></>) : (<><p className="font-semibold">{r.aggregate.count} review{r.aggregate.count === 1 ? '' : 's'}</p><p className="text-sm text-muted">{r.aggregate.note}</p></>)}
            </CardBody>
          </Card>
        </div>
      )}
    </QueryView>
  );
}
