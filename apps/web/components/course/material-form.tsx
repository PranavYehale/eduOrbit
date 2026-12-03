'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { ApiError, patch, post, uploadFile } from '@/lib/api';
import { bytes, fromLocalInput, toLocalInput } from '@/lib/format';
import { toast } from 'sonner';

export interface MaterialDraft {
  id?: string;
  unitId: string | null;
  title: string;
  description: string | null;
  kind: 'FILE' | 'LINK' | 'VIDEO' | 'NOTE';
  url: string | null;
  body: string | null;
  file: { id: string; name: string; sizeBytes: number } | null;
  isDownloadable: boolean;
  isRequired: boolean;
  releaseAt: string | null;
}

export function MaterialDialog({ open, onClose, offeringId, units, initial }: { open: boolean; onClose: () => void; offeringId: string; units: { id: string; title: string }[]; initial: MaterialDraft }) {
  const qc = useQueryClient();
  const [m, setM] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => { setM(initial); setErrors({}); }, [initial, open]);
  const set = <K extends keyof MaterialDraft>(k: K, v: MaterialDraft[K]) => setM((x) => ({ ...x, [k]: v }));

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const r = await uploadFile(f, { purpose: 'MATERIAL', offeringId });
      set('file', { id: r.id, name: r.name, sizeBytes: r.sizeBytes });
      if (!m.title) set('title', r.name.replace(/\.[^.]+$/, ''));
      setErrors((e) => ({ ...e, fileId: '' }));
    } catch (e) {
      setErrors((x) => ({ ...x, fileId: (e as Error).message }));
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setErrors({});
    const body = { unitId: m.unitId, title: m.title, description: m.description, kind: m.kind, url: m.kind === 'LINK' || m.kind === 'VIDEO' ? m.url : null, body: m.kind === 'NOTE' ? m.body : null, fileId: m.kind === 'FILE' || (m.kind === 'VIDEO' && !m.url) ? m.file?.id ?? null : null, isDownloadable: m.isDownloadable, isRequired: m.isRequired, releaseAt: m.releaseAt };
    try {
      if (m.id) await patch(`/materials/${m.id}`, body);
      else await post(`/offerings/${offeringId}/materials`, body);
      toast.success(m.id ? 'Material updated' : 'Material added');
      await qc.invalidateQueries({ queryKey: ['content', offeringId] });
      onClose();
    } catch (e) {
      setErrors((e as ApiError).fieldErrors ?? { _: (e as Error).message });
      if (!(e as ApiError).fieldErrors) toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()} title={m.id ? 'Edit material' : 'Add material'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy} disabled={uploading}>{m.id ? 'Save changes' : 'Add material'}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" htmlFor="m-kind">
            <Select id="m-kind" value={m.kind} onChange={(e) => set('kind', e.target.value as MaterialDraft['kind'])}>
              <option value="FILE">File (PDF, slides, notes, code, ZIP…)</option>
              <option value="VIDEO">Video link</option>
              <option value="LINK">Web link</option>
              <option value="NOTE">Text note</option>
            </Select>
          </Field>
          <Field label="Unit" htmlFor="m-unit">
            <Select id="m-unit" value={m.unitId ?? ''} onChange={(e) => set('unitId', e.target.value || null)}>
              <option value="">General (no unit)</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.title}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Title" htmlFor="m-title" required error={errors.title}>
          <Input id="m-title" value={m.title} onChange={(e) => set('title', e.target.value)} invalid={!!errors.title} />
        </Field>
        {m.kind === 'FILE' && (
          <Field label="File" htmlFor="m-file" required error={errors.fileId} hint="Up to 100 MB. The file’s contents are checked against its extension.">
            <div className="space-y-2">
              {m.file && <p className="rounded-lg bg-canvas px-3 py-2 text-sm">{m.file.name} <span className="text-muted">· {bytes(m.file.sizeBytes)}</span></p>}
              <input id="m-file" type="file" onChange={(e) => onFile(e.target.files?.[0])} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700" />
              {uploading && <p className="text-xs text-muted">Uploading…</p>}
            </div>
          </Field>
        )}
        {(m.kind === 'LINK' || m.kind === 'VIDEO') && (
          <Field label="URL" htmlFor="m-url" required error={errors.url} hint={m.kind === 'VIDEO' ? 'YouTube links are embedded in the course page.' : undefined}>
            <Input id="m-url" type="url" placeholder="https://" value={m.url ?? ''} onChange={(e) => set('url', e.target.value)} invalid={!!errors.url} />
          </Field>
        )}
        {m.kind === 'NOTE' && (
          <Field label="Note" htmlFor="m-body" required error={errors.body}>
            <Textarea id="m-body" rows={6} value={m.body ?? ''} onChange={(e) => set('body', e.target.value)} invalid={!!errors.body} />
          </Field>
        )}
        <Field label="Description" htmlFor="m-desc">
          <Textarea id="m-desc" rows={2} value={m.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="Release on (IST)" htmlFor="m-rel" hint="Leave empty to make it available immediately.">
          <Input id="m-rel" type="datetime-local" value={toLocalInput(m.releaseAt)} onChange={(e) => set('releaseAt', fromLocalInput(e.target.value))} />
        </Field>
        <div className="space-y-2">
          <Checkbox label="Required for completion" description="Counts towards course progress and certificate eligibility." checked={m.isRequired} onChange={(e) => set('isRequired', e.target.checked)} />
          {m.kind === 'FILE' && <Checkbox label="Allow download" description="If off, students can only preview the file." checked={m.isDownloadable} onChange={(e) => set('isDownloadable', e.target.checked)} />}
        </div>
      </div>
    </Dialog>
  );
}
