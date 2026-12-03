'use client';
import { SESSION_TYPES } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, ExternalLink, PlayCircle, Users, Video } from 'lucide-react';
import { useState } from 'react';
import { useOffering } from '@/components/course/context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Badge, EmptyState, QueryView, StateBadge } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { TableWrap } from '@/components/ui/table';
import { ApiError, get, patch, post, put } from '@/lib/api';
import { fmtDate, fmtTime, fromLocalInput, toLocalInput } from '@/lib/format';
import { useAction } from '@/lib/hooks';

interface S { id: string; title: string; description: string | null; type: string; status: string; startAt: string; endAt: string; meetingUrl: string | null; recordingUrl: string | null; hostName: string; attendeeCount?: number; attendanceTaken: boolean; attended?: boolean | null }
interface Draft { id?: string; title: string; description: string; type: string; startAt: string | null; endAt: string | null; meetingUrl: string; recordingUrl: string }

export default function Sessions() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['sessions', o.id], queryFn: () => get<S[]>(`/offerings/${o.id}/sessions`) });
  const [d, setD] = useState<Draft | null>(null);
  const [att, setAtt] = useState<S | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const confirm = useConfirm();
  const save = useAction(async () => {
    const body = { title: d!.title, description: d!.description || null, type: d!.type, startAt: d!.startAt, endAt: d!.endAt, meetingUrl: d!.meetingUrl || null, recordingUrl: d!.recordingUrl || null };
    try { return d!.id ? await patch(`/sessions/${d!.id}`, body) : await post(`/offerings/${o.id}/sessions`, body); } catch (e) { setErrors((e as ApiError).fieldErrors ?? {}); throw e; }
  }, { success: 'Session saved', invalidate: [['sessions', o.id]], onSuccess: () => setD(null) });
  const status = useAction(({ id, s }: { id: string; s: string }) => post(`/sessions/${id}/status`, { status: s }), { success: 'Session updated', invalidate: [['sessions', o.id]] });
  const manage = o.access.canManage;
  const now = Date.now();
  return (
    <>
      {confirm.node}
      {manage && <div className="mb-4 flex justify-end"><Button onClick={() => { const s = new Date(Date.now() + 86400000); s.setUTCHours(8, 30, 0, 0); setErrors({}); setD({ title: '', description: '', type: 'LECTURE', startAt: s.toISOString(), endAt: new Date(s.getTime() + 3600000).toISOString(), meetingUrl: '', recordingUrl: '' }); }}><CalendarPlus className="h-4 w-4" aria-hidden />Schedule session</Button></div>}
      <QueryView q={q}>
        {(rows) => rows.length ? (
          <Card>
            <TableWrap caption="Lectures and webinars">
              <table className="table-base">
                <thead><tr><th>Session</th><th>Type</th><th>Date</th><th>Time (IST)</th><th>Status</th><th>{manage ? 'Attendance' : 'Attended'}</th><th>Links</th>{manage && <th />}</tr></thead>
                <tbody>
                  {rows.map((s) => {
                    const live = s.status === 'SCHEDULED' && +new Date(s.startAt) - 15 * 60_000 <= now && +new Date(s.endAt) >= now;
                    return (
                      <tr key={s.id}>
                        <td className="min-w-[200px]"><span className="font-medium">{s.title}</span><span className="block text-xs text-muted">Host: {s.hostName}</span></td>
                        <td><Badge tone={s.type === 'WEBINAR' ? 'violet' : 'neutral'}>{s.type.toLowerCase()}</Badge></td>
                        <td className="whitespace-nowrap">{fmtDate(s.startAt)}</td>
                        <td className="whitespace-nowrap text-muted">{fmtTime(s.startAt)}–{fmtTime(s.endAt)}</td>
                        <td>{live ? <Badge tone="ok">Live now</Badge> : <StateBadge status={s.status} />}</td>
                        <td>{manage ? (s.attendanceTaken ? `${s.attendeeCount} present` : '—') : s.attended == null ? '—' : s.attended ? <Badge tone="ok">Present</Badge> : <Badge tone="bad">Absent</Badge>}</td>
                        <td className="whitespace-nowrap">
                          {s.meetingUrl && s.status === 'SCHEDULED' && <a href={s.meetingUrl} target="_blank" rel="noopener noreferrer" className="mr-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline"><Video className="h-4 w-4" aria-hidden />Join</a>}
                          {s.recordingUrl && <a href={s.recordingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline"><PlayCircle className="h-4 w-4" aria-hidden />Recording</a>}
                          {!s.meetingUrl && !s.recordingUrl && <span className="text-xs text-muted">In person</span>}
                        </td>
                        {manage && (
                          <td className="whitespace-nowrap text-right">
                            <Button size="sm" variant="ghost" onClick={() => setAtt(s)}><Users className="h-4 w-4" aria-hidden />Attendance</Button>
                            <Button size="sm" variant="ghost" onClick={() => { setErrors({}); setD({ id: s.id, title: s.title, description: s.description ?? '', type: s.type, startAt: s.startAt, endAt: s.endAt, meetingUrl: s.meetingUrl ?? '', recordingUrl: s.recordingUrl ?? '' }); }}>Edit</Button>
                            {s.status === 'SCHEDULED' && <Button size="sm" variant="ghost" onClick={async () => (await confirm.ask({ title: 'Cancel this session?', body: 'Enrolled students will be notified.', confirm: 'Cancel session', danger: true })) && status.mutate({ id: s.id, s: 'CANCELLED' })}>Cancel</Button>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
          </Card>
        ) : <Card><EmptyState icon={Video} title="No lectures or webinars scheduled">{manage ? 'Schedule one — students are notified automatically.' : undefined}</EmptyState></Card>}
      </QueryView>
      <p className="mt-3 text-xs text-muted">EduOrbit links to your meeting provider (Google Meet, Teams, Zoom…). It does not host video calls itself.</p>
      <Dialog open={!!d} onOpenChange={(v) => !v && setD(null)} title={d?.id ? 'Edit session' : 'Schedule session'} footer={<><Button variant="secondary" onClick={() => setD(null)}>Cancel</Button><Button disabled={!d?.title.trim()} loading={save.isPending} onClick={() => save.mutate(undefined)}>Save</Button></>}>
        {d && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" htmlFor="ss-t" className="sm:col-span-2" error={errors.title}><Input id="ss-t" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field>
            <Field label="Type" htmlFor="ss-ty"><Select id="ss-ty" value={d.type} onChange={(e) => setD({ ...d, type: e.target.value })}>{SESSION_TYPES.map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</option>)}</Select></Field>
            <div />
            <Field label="Starts (IST)" htmlFor="ss-s"><Input id="ss-s" type="datetime-local" value={toLocalInput(d.startAt)} onChange={(e) => setD({ ...d, startAt: fromLocalInput(e.target.value) })} /></Field>
            <Field label="Ends (IST)" htmlFor="ss-e" error={errors.endAt}><Input id="ss-e" type="datetime-local" value={toLocalInput(d.endAt)} onChange={(e) => setD({ ...d, endAt: fromLocalInput(e.target.value) })} /></Field>
            <Field label="Meeting link" htmlFor="ss-m" className="sm:col-span-2" hint="Optional — leave empty for in-person sessions" error={errors.meetingUrl}><Input id="ss-m" type="url" placeholder="https://" value={d.meetingUrl} onChange={(e) => setD({ ...d, meetingUrl: e.target.value })} /></Field>
            <Field label="Recording link" htmlFor="ss-r" className="sm:col-span-2" error={errors.recordingUrl}><Input id="ss-r" type="url" placeholder="https://" value={d.recordingUrl} onChange={(e) => setD({ ...d, recordingUrl: e.target.value })} /></Field>
            <Field label="Description" htmlFor="ss-d" className="sm:col-span-2"><Textarea id="ss-d" rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
          </div>
        )}
      </Dialog>
      {att && <AttendanceDialog s={att} onClose={() => setAtt(null)} />}
    </>
  );
}

function AttendanceDialog({ s, onClose }: { s: S; onClose: () => void }) {
  const o = useOffering();
  const q = useQuery({ queryKey: ['attendance', s.id], queryFn: () => get<{ userId: string; name: string; rollNo: string | null; attended: boolean }[]>(`/sessions/${s.id}/attendance`) });
  const [present, setPresent] = useState<Set<string> | null>(null);
  const set = present ?? new Set(q.data?.filter((r) => r.attended).map((r) => r.userId));
  const save = useAction(() => put(`/sessions/${s.id}/attendance`, { attendedUserIds: [...set] }), { success: 'Attendance saved', invalidate: [['sessions', o.id], ['attendance', s.id]], onSuccess: onClose });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={`Attendance — ${s.title}`} description="Saving marks the session as completed. Attended sessions count towards course progress." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate(undefined)}>Save attendance ({set.size})</Button></>}>
      <QueryView q={q}>
        {(rows) => (
          <div className="space-y-2">
            <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setPresent(new Set(rows.map((r) => r.userId)))}>All present</Button><Button size="sm" variant="ghost" onClick={() => setPresent(new Set())}>Clear</Button></div>
            <ul className="max-h-[50vh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
              {rows.map((r) => (
                <li key={r.userId}><label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={set.has(r.userId)} onChange={(e) => { const n = new Set(set); e.target.checked ? n.add(r.userId) : n.delete(r.userId); setPresent(n); }} /><span className="w-10 tabular-nums text-muted">{r.rollNo}</span>{r.name}</label></li>
              ))}
            </ul>
          </div>
        )}
      </QueryView>
    </Dialog>
  );
}
