'use client';
import { EVENT_TYPES } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Badge, QueryView, type Tone } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Segmented } from '@/components/ui/tabs';
import { del, get, post } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDate, fmtDateTime, fmtTime, fromLocalInput, toLocalInput } from '@/lib/format';
import { useAction } from '@/lib/hooks';

interface E { id: string; title: string; type: string; startAt: string; endAt: string; allDay: boolean; offeringId: string | null; offeringTitle?: string | null; link?: string; description?: string | null; editable?: boolean }
const TYPE: Record<string, { label: string; tone: Tone; dot: string }> = {
  DEADLINE: { label: 'Deadline', tone: 'warn', dot: 'bg-amber-500' },
  EXAM: { label: 'Test / exam', tone: 'bad', dot: 'bg-bad-600' },
  LECTURE: { label: 'Lecture', tone: 'brand', dot: 'bg-brand-600' },
  WEBINAR: { label: 'Webinar', tone: 'violet', dot: 'bg-violet-500' },
  HOLIDAY: { label: 'Holiday', tone: 'ok', dot: 'bg-ok-600' },
  EVENT: { label: 'Event', tone: 'info', dot: 'bg-info-600' },
  PERSONAL: { label: 'Reminder', tone: 'neutral', dot: 'bg-muted' },
};
// Display dates in IST regardless of device time zone.
const ist = (v: string) => new Date(new Date(v).getTime() + (330 + new Date().getTimezoneOffset()) * 60_000);

export default function CalendarPage() {
  const [cursor, setCursor] = useState(() => ist(new Date().toISOString()));
  const [view, setView] = useState<'month' | 'agenda'>('month');
  const [types, setTypes] = useState<Set<string>>(new Set(EVENT_TYPES));
  const [selected, setSelected] = useState<E | null>(null);
  const [create, setCreate] = useState<{ title: string; startAt: string | null; endAt: string | null; allDay: boolean; description: string } | null>(null);
  const from = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
  const to = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
  const q = useQuery({ queryKey: ['calendar', from.toISOString()], queryFn: () => get<E[]>('/calendar', { from: addDays(from, -1).toISOString(), to: addDays(to, 1).toISOString() }) });
  const save = useAction(() => post('/calendar/events', { ...create, type: 'PERSONAL', description: create?.description || null }), { success: 'Reminder added', invalidate: [['calendar']], onSuccess: () => setCreate(null) });
  const remove = useAction((id: string) => del(`/calendar/events/${id}`), { success: 'Removed', invalidate: [['calendar']], onSuccess: () => setSelected(null) });
  const events = useMemo(() => (q.data ?? []).filter((e) => types.has(e.type)), [q.data, types]);
  const days: Date[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const today = ist(new Date().toISOString());
  const on = (d: Date) => events.filter((e) => { const s = ist(e.startAt), en = ist(e.endAt); return isSameDay(s, d) || (s < d && en >= d); });

  return (
    <>
      <PageHeader title="Calendar" description="Deadlines, tests, lectures, holidays and your own reminders. Times are in IST." actions={<Button onClick={() => { const s = new Date(Date.now() + 3600000); setCreate({ title: '', startAt: s.toISOString(), endAt: new Date(s.getTime() + 3600000).toISOString(), allDay: false, description: '' }); }}><Plus className="h-4 w-4" aria-hidden />Add reminder</Button>} />
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <Button variant="secondary" size="sm" onClick={() => setCursor(ist(new Date().toISOString()))}>Today</Button>
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setCursor(addMonths(cursor, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setCursor(addMonths(cursor, 1))}><ChevronRight className="h-4 w-4" /></Button>
        <h2 className="text-lg font-semibold" aria-live="polite">{format(cursor, 'MMMM yyyy')}</h2>
        <div className="ml-auto"><Segmented label="View" value={view} onChange={setView} options={[{ value: 'month', label: 'Month' }, { value: 'agenda', label: 'Agenda' }]} /></div>
        <div className="flex w-full flex-wrap gap-1.5" role="group" aria-label="Filter by event type">
          {Object.entries(TYPE).map(([k, t]) => (
            <button key={k} aria-pressed={types.has(k)} onClick={() => setTypes((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })} className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium', types.has(k) ? 'border-line-strong bg-white' : 'border-transparent bg-canvas text-muted line-through')}>
              <span className={cn('h-2 w-2 rounded-full', t.dot)} aria-hidden />{t.label}
            </button>
          ))}
        </div>
      </Card>
      <QueryView q={q}>
        {() => view === 'month' ? (
          <Card className="overflow-hidden">
            <div className="hidden grid-cols-7 border-b border-line bg-canvas text-center text-xs font-semibold text-muted md:grid">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="py-2">{d}</div>)}</div>
            <div className="grid grid-cols-1 md:grid-cols-7">
              {days.map((d) => {
                const evs = on(d);
                const muted = !isSameMonth(d, cursor);
                if (muted && !evs.length) return <div key={d.toISOString()} className="hidden min-h-[108px] border-b border-r border-line bg-canvas/50 md:block" />;
                return (
                  <div key={d.toISOString()} className={cn('min-h-[108px] border-b border-line p-1.5 md:border-r', muted && 'bg-canvas/50', !evs.length && 'hidden md:block')}>
                    <p className={cn('mb-1 inline-grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-semibold', isSameDay(d, today) ? 'bg-brand-600 text-white' : muted ? 'text-muted' : '')}>
                      <span className="md:hidden">{format(d, 'EEE d MMM')}</span><span className="hidden md:inline">{format(d, 'd')}</span>
                    </p>
                    <ul className="space-y-1">
                      {evs.slice(0, 4).map((e) => (
                        <li key={e.id + d.toISOString()}>
                          <button onClick={() => setSelected(e)} className="flex w-full items-center gap-1.5 truncate rounded px-1 py-0.5 text-left text-xs hover:bg-brand-50">
                            <span className={cn('h-2 w-2 shrink-0 rounded-full', TYPE[e.type]?.dot)} aria-hidden />
                            <span className="truncate">{!e.allDay && <span className="text-muted">{fmtTime(e.startAt)} </span>}{e.title}</span>
                          </button>
                        </li>
                      ))}
                      {evs.length > 4 && <li className="px-1 text-xs text-muted">+{evs.length - 4} more</li>}
                    </ul>
                  </div>
                );
              })}
            </div>
          </Card>
        ) : (
          <Card>
            {events.filter((e) => isSameMonth(ist(e.startAt), cursor)).length ? (
              <ul className="divide-y divide-line">
                {events.filter((e) => isSameMonth(ist(e.startAt), cursor)).map((e) => (
                  <li key={e.id}><button onClick={() => setSelected(e)} className="flex w-full flex-wrap items-center gap-3 px-5 py-3 text-left hover:bg-canvas"><span className="w-28 text-sm font-semibold">{fmtDate(e.startAt, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span className="w-20 text-xs text-muted">{e.allDay ? 'All day' : fmtTime(e.startAt)}</span><span className="min-w-0 flex-1 truncate">{e.title}{e.offeringTitle && <span className="block text-xs text-muted">{e.offeringTitle}</span>}</span><Badge tone={TYPE[e.type]?.tone}>{TYPE[e.type]?.label}</Badge></button></li>
                ))}
              </ul>
            ) : <p className="px-5 py-10 text-center text-sm text-muted">Nothing scheduled this month.</p>}
          </Card>
        )}
      </QueryView>
      <Dialog open={!!selected} onOpenChange={(v) => !v && setSelected(null)} title={selected?.title ?? ''} footer={selected && (<>{selected.editable && <Button variant="danger" onClick={() => remove.mutate(selected.id)}><Trash2 className="h-4 w-4" aria-hidden />Delete</Button>}{selected.link && <Link href={selected.link} className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white">Open</Link>}</>)}>
        {selected && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted">Type</dt><dd><Badge tone={TYPE[selected.type]?.tone}>{TYPE[selected.type]?.label}</Badge></dd>
            <dt className="text-muted">When</dt><dd>{selected.allDay ? `${fmtDate(selected.startAt)} – ${fmtDate(selected.endAt)}` : selected.startAt === selected.endAt ? fmtDateTime(selected.startAt) : `${fmtDateTime(selected.startAt)} – ${fmtTime(selected.endAt)}`}</dd>
            {selected.offeringTitle && <><dt className="text-muted">Course</dt><dd>{selected.offeringTitle}</dd></>}
            {selected.description && <><dt className="text-muted">Details</dt><dd className="prose-plain">{selected.description}</dd></>}
          </dl>
        )}
      </Dialog>
      <Dialog open={!!create} onOpenChange={(v) => !v && setCreate(null)} title="Add a personal reminder" description="Only you can see it." footer={<><Button variant="secondary" onClick={() => setCreate(null)}>Cancel</Button><Button disabled={!create?.title.trim()} loading={save.isPending} onClick={() => save.mutate(undefined)}>Add reminder</Button></>}>
        {create && (
          <div className="space-y-4">
            <Field label="Title" htmlFor="ev-t"><Input id="ev-t" value={create.title} onChange={(e) => setCreate({ ...create, title: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Starts" htmlFor="ev-s"><Input id="ev-s" type="datetime-local" value={toLocalInput(create.startAt)} onChange={(e) => setCreate({ ...create, startAt: fromLocalInput(e.target.value) })} /></Field>
              <Field label="Ends" htmlFor="ev-e"><Input id="ev-e" type="datetime-local" value={toLocalInput(create.endAt)} onChange={(e) => setCreate({ ...create, endAt: fromLocalInput(e.target.value) })} /></Field>
            </div>
            <Checkbox label="All day" checked={create.allDay} onChange={(e) => setCreate({ ...create, allDay: e.target.checked })} />
            <Field label="Notes" htmlFor="ev-d"><Textarea id="ev-d" rows={2} value={create.description} onChange={(e) => setCreate({ ...create, description: e.target.value })} /></Field>
          </div>
        )}
      </Dialog>
    </>
  );
}
