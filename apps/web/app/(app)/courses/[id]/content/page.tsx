'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Download, Eye, FileText, Link2, Lock, Pencil, Plus, StickyNote, Trash2, Video } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { useOffering } from '@/components/course/context';
import { MaterialDialog, type MaterialDraft } from '@/components/course/material-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm, Dialog } from '@/components/ui/dialog';
import { Badge, EmptyState, QueryView, StateBadge, SubmissionBadge } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Sortable } from '@/components/ui/sortable';
import { del, get, openFile, patch, post } from '@/lib/api';
import { cn } from '@/lib/cn';
import { bytes, fmtDate, fmtDateTime, fromLocalInput, toLocalInput } from '@/lib/format';

interface Mat { id: string; unitId: string | null; title: string; description: string | null; kind: MaterialDraft['kind']; url: string | null; body: string | null; file: { id: string; name: string; mimeType: string; sizeBytes: number } | null; isDownloadable: boolean; isRequired: boolean; releaseAt: string | null; locked: boolean; completed: boolean }
interface Asg { id: string; unitId: string | null; title: string; kind: string; status: string; dueAt: string; maxMarks: number; submissionStatus?: string }
interface Counts { video: number; material: number; link: number; assignment: number; completedRequired: number; totalRequired: number }
interface Unit { id: string; title: string; description: string | null; position: number; releaseAt: string | null; locked: boolean; materials: Mat[]; assignments: Asg[]; counts: Counts }
interface Content { units: Unit[]; general: { materials: Mat[]; assignments: Asg[]; counts: Counts }; counts: Counts & { quiz: number }; canManage: boolean }

const blank = (unitId: string | null): MaterialDraft => ({ unitId, title: '', description: null, kind: 'FILE', url: null, body: null, file: null, isDownloadable: true, isRequired: true, releaseAt: null });
const ICON = { FILE: FileText, VIDEO: Video, LINK: Link2, NOTE: StickyNote } as const;

function youtubeId(url: string | null) {
  if (!url) return null;
  const m = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/.exec(url);
  return m ? m[1] : null;
}

export default function ContentPage() {
  const o = useOffering();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['content', o.id], queryFn: () => get<Content>(`/offerings/${o.id}/content`) });
  const [editing, setEditing] = useState<MaterialDraft | null>(null);
  const [unitEdit, setUnitEdit] = useState<{ id?: string; title: string; description: string; releaseAt: string | null } | null>(null);
  const [video, setVideo] = useState<Mat | null>(null);
  const [note, setNote] = useState<Mat | null>(null);
  const confirm = useConfirm();
  const refresh = () => qc.invalidateQueries({ queryKey: ['content', o.id] });

  const toggle = async (m: Mat) => {
    try {
      if (m.completed) await del(`/materials/${m.id}/complete`);
      else await post(`/materials/${m.id}/complete`);
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['offering', o.id] })]);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const open = async (m: Mat, disposition: 'inline' | 'attachment') => {
    try {
      if (m.kind === 'FILE' && m.file) await openFile(m.file.id, disposition);
      else if (m.kind === 'VIDEO' && youtubeId(m.url)) setVideo(m);
      else if (m.kind === 'NOTE') setNote(m);
      else if (m.url) window.open(m.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const removeMaterial = async (m: Mat) => {
    if (!(await confirm.ask({ title: `Delete “${m.title}”?`, body: 'Students will no longer see it. Completion history is kept.', confirm: 'Delete', danger: true }))) return;
    await del(`/materials/${m.id}`).then(() => toast.success('Material deleted'), (e) => toast.error(e.message));
    refresh();
  };
  const removeUnit = async (u: Unit) => {
    if (!(await confirm.ask({ title: `Delete unit “${u.title}”?`, confirm: 'Delete unit', danger: true }))) return;
    await del(`/units/${u.id}`).then(() => toast.success('Unit deleted'), (e) => toast.error(e.message));
    refresh();
  };
  const saveUnit = async () => {
    if (!unitEdit) return;
    try {
      const body = { title: unitEdit.title, description: unitEdit.description || null, releaseAt: unitEdit.releaseAt };
      if (unitEdit.id) await patch(`/units/${unitEdit.id}`, body);
      else await post(`/offerings/${o.id}/units`, body);
      toast.success(unitEdit.id ? 'Unit updated' : 'Unit added');
      setUnitEdit(null);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const reorderUnits = async (ids: string[]) => {
    qc.setQueryData<Content>(['content', o.id], (c) => (c ? { ...c, units: ids.map((id) => c.units.find((u) => u.id === id)!) } : c));
    await post(`/offerings/${o.id}/units/reorder`, { ids }).catch((e) => toast.error(e.message));
    refresh();
  };
  const reorderMaterials = async (unitId: string | null, ids: string[]) => {
    await post(`/offerings/${o.id}/materials/reorder`, { unitId, ids }).catch((e) => toast.error(e.message));
    refresh();
  };

  const MaterialRow = ({ m, manage, controls }: { m: Mat; manage: boolean; controls?: React.ReactNode }) => {
    const Icon = ICON[m.kind];
    return (
      <div className={cn('flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white px-3 py-2.5', m.locked && !manage && 'opacity-70')}>
        {controls}
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600"><Icon className="h-4 w-4" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">{m.title}</p>
          <p className="text-xs text-muted">
            {m.kind === 'FILE' && m.file ? `${m.file.name} · ${bytes(m.file.sizeBytes)}` : m.kind === 'VIDEO' ? 'Video' : m.kind === 'LINK' ? 'Web link' : 'Note'}
            {!m.isRequired && ' · Optional'}
            {m.locked && ` · Available ${fmtDateTime(m.releaseAt)}`}
          </p>
          {m.description && <p className="mt-0.5 text-xs text-muted">{m.description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {m.locked && !manage ? (
            <Badge icon={Lock}>Locked</Badge>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={() => open(m, 'inline')}><Eye className="h-4 w-4" aria-hidden />{m.kind === 'LINK' ? 'Open' : 'View'}</Button>
              {m.kind === 'FILE' && m.isDownloadable && <Button size="sm" variant="ghost" onClick={() => open(m, 'attachment')}><Download className="h-4 w-4" aria-hidden />Download</Button>}
            </>
          )}
          {o.access.isLearner && !m.locked && (
            <label className={cn('ml-1 inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold', m.completed ? 'border-ok-600/30 bg-ok-50 text-ok-600' : 'border-line-strong text-muted')}>
              <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={m.completed} onChange={() => toggle(m)} />
              {m.completed ? 'Completed' : 'Mark complete'}
            </label>
          )}
          {manage && (
            <>
              <Button size="icon" variant="ghost" aria-label={`Edit ${m.title}`} onClick={() => setEditing({ ...m, file: m.file })}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label={`Delete ${m.title}`} onClick={() => removeMaterial(m)}><Trash2 className="h-4 w-4 text-bad-600" /></Button>
            </>
          )}
        </div>
      </div>
    );
  };

  const AsgRow = ({ a, manage }: { a: Asg; manage: boolean }) => (
    <Link href={`/assignments/${a.id}`} className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-100 bg-amber-50/60 px-3 py-2.5 hover:border-amber-400">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700"><ClipboardList className="h-4 w-4" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{a.title}</p>
        <p className="text-xs text-muted">Assignment · {a.maxMarks} marks · Due {fmtDateTime(a.dueAt)}</p>
      </div>
      {manage ? <StateBadge status={a.status} /> : a.submissionStatus && <SubmissionBadge status={a.submissionStatus} />}
    </Link>
  );

  const CountChips = ({ c }: { c: Counts }) => (
    <span className="flex flex-wrap gap-1.5 text-xs text-muted">
      {c.material > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5"><FileText className="h-3 w-3" aria-hidden />{c.material} material{c.material > 1 ? 's' : ''}</span>}
      {c.video > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5"><Video className="h-3 w-3" aria-hidden />{c.video} video{c.video > 1 ? 's' : ''}</span>}
      {c.link > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5"><Link2 className="h-3 w-3" aria-hidden />{c.link} link{c.link > 1 ? 's' : ''}</span>}
      {c.assignment > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-700"><ClipboardList className="h-3 w-3" aria-hidden />{c.assignment} assignment{c.assignment > 1 ? 's' : ''}</span>}
    </span>
  );

  return (
    <>
      {confirm.node}
      <QueryView q={q}>
        {(c) => {
          const manage = c.canManage;
          const empty = !c.units.length && !c.general.materials.length && !c.general.assignments.length;
          return (
            <div className="space-y-4">
              {manage && (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setUnitEdit({ title: '', description: '', releaseAt: null })}><Plus className="h-4 w-4" aria-hidden />Add unit</Button>
                  <Button variant="secondary" onClick={() => setEditing(blank(c.units[0]?.id ?? null))}><Plus className="h-4 w-4" aria-hidden />Add material</Button>
                  <Link href={`/assignments/new?offeringId=${o.id}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-white px-4 text-sm font-semibold hover:bg-canvas"><Plus className="h-4 w-4" aria-hidden />New assignment</Link>
                </div>
              )}
              {empty && <Card><EmptyState icon={FileText} title="No content yet">{manage ? 'Start by adding a unit, then add materials and assignments to it.' : 'Your teacher hasn’t added materials yet.'}</EmptyState></Card>}
              {(c.general.materials.length > 0 || c.general.assignments.length > 0) && (
                <Card className="p-4">
                  <h2 className="mb-3 font-semibold">General</h2>
                  <div className="space-y-2">
                    <Sortable label="General materials" items={c.general.materials} disabled={!manage} onReorder={(ids) => reorderMaterials(null, ids)} render={(m, ctrl) => <MaterialRow m={m} manage={manage} controls={ctrl} />} />
                    {c.general.assignments.map((a) => <AsgRow key={a.id} a={a} manage={manage} />)}
                  </div>
                </Card>
              )}
              <Sortable
                label="Course units"
                items={c.units}
                disabled={!manage}
                onReorder={reorderUnits}
                render={(u, ctrl) => (
                  <details className="group rounded-xl border border-line bg-white" open={c.units.length <= 3 || undefined}>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                      {manage && ctrl}
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white">{u.position}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{u.title}</span>
                        <span className="mt-1 block"><CountChips c={u.counts} /></span>
                      </span>
                      {u.locked && <Badge icon={Lock}>Opens {fmtDate(u.releaseAt)}</Badge>}
                      {o.access.isLearner && u.counts.totalRequired > 0 && (
                        <span className="text-xs font-semibold tabular-nums text-muted">{u.counts.completedRequired}/{u.counts.totalRequired} done</span>
                      )}
                      <span className="text-muted transition-transform group-open:rotate-180" aria-hidden>▾</span>
                    </summary>
                    <div className="space-y-2 border-t border-line bg-canvas/50 p-4">
                      {u.description && <p className="prose-plain text-sm text-muted">{u.description}</p>}
                      {u.materials.length === 0 && u.assignments.length === 0 && <p className="text-sm text-muted">Nothing in this unit yet.</p>}
                      <Sortable label={`Materials in ${u.title}`} items={u.materials} disabled={!manage} onReorder={(ids) => reorderMaterials(u.id, ids)} render={(m, mc) => <MaterialRow m={m} manage={manage} controls={mc} />} />
                      {u.assignments.map((a) => <AsgRow key={a.id} a={a} manage={manage} />)}
                      {manage && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button size="sm" variant="secondary" onClick={() => setEditing(blank(u.id))}><Plus className="h-3.5 w-3.5" aria-hidden />Material</Button>
                          <Button size="sm" variant="ghost" onClick={() => setUnitEdit({ id: u.id, title: u.title, description: u.description ?? '', releaseAt: u.releaseAt })}><Pencil className="h-3.5 w-3.5" aria-hidden />Edit unit</Button>
                          <Button size="sm" variant="ghost" onClick={() => removeUnit(u)}><Trash2 className="h-3.5 w-3.5 text-bad-600" aria-hidden />Delete unit</Button>
                        </div>
                      )}
                    </div>
                  </details>
                )}
              />
              {editing && <MaterialDialog open onClose={() => setEditing(null)} offeringId={o.id} units={c.units} initial={editing} />}
            </div>
          );
        }}
      </QueryView>
      <Dialog open={!!unitEdit} onOpenChange={(v) => !v && setUnitEdit(null)} title={unitEdit?.id ? 'Edit unit' : 'Add unit'} footer={<><Button variant="secondary" onClick={() => setUnitEdit(null)}>Cancel</Button><Button onClick={saveUnit} disabled={!unitEdit?.title.trim()}>{unitEdit?.id ? 'Save unit' : 'Add unit'}</Button></>}>
        {unitEdit && (
          <div className="space-y-4">
            <Field label="Title" htmlFor="u-title" required><Input id="u-title" placeholder="Unit I — Introduction" value={unitEdit.title} onChange={(e) => setUnitEdit({ ...unitEdit, title: e.target.value })} /></Field>
            <Field label="Description" htmlFor="u-desc"><Textarea id="u-desc" rows={3} value={unitEdit.description} onChange={(e) => setUnitEdit({ ...unitEdit, description: e.target.value })} /></Field>
            <Field label="Release on (IST)" htmlFor="u-rel" hint="Optional. Students see the unit title but not its materials until then."><Input id="u-rel" type="datetime-local" value={toLocalInput(unitEdit.releaseAt)} onChange={(e) => setUnitEdit({ ...unitEdit, releaseAt: fromLocalInput(e.target.value) })} /></Field>
          </div>
        )}
      </Dialog>
      <Dialog open={!!video} onOpenChange={(v) => !v && setVideo(null)} title={video?.title ?? ''} wide>
        {video && youtubeId(video.url) && (
          <div className="aspect-video w-full overflow-hidden rounded-lg bg-ink">
            <iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${youtubeId(video.url)}`} title={video.title} allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          </div>
        )}
      </Dialog>
      <Dialog open={!!note} onOpenChange={(v) => !v && setNote(null)} title={note?.title ?? ''}>
        <p className="prose-plain text-sm">{note?.body}</p>
      </Dialog>
    </>
  );
}
