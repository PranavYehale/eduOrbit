'use client';
import { COURSE_TYPES } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CourseCard } from '@/components/course/course-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState, QueryView } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Segmented } from '@/components/ui/tabs';
import { ApiError, get, post } from '@/lib/api';
import { useMe, useStructure } from '@/lib/hooks';
import type { Offering, Page } from '@/lib/types';

export default function TeachingCourses() {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'PUBLISHED' | 'DRAFT' | 'ARCHIVED'>('PUBLISHED');
  const q = useQuery({ queryKey: ['offerings', 'teaching', filter], queryFn: () => get<Page<Offering>>('/offerings', { scope: 'teaching', status: filter, pageSize: 100 }) });
  return (
    <>
      <PageHeader title="My courses" description="Courses where you are an owner, instructor or evaluator." actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" aria-hidden />New course</Button>} />
      <div className="mb-4"><Segmented label="Status" value={filter} onChange={setFilter} options={[{ value: 'PUBLISHED', label: 'Published' }, { value: 'DRAFT', label: 'Drafts' }, { value: 'ARCHIVED', label: 'Archived' }]} /></div>
      <QueryView q={q}>
        {(d) => d.items.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {d.items.map((o) => <CourseCard key={o.id} o={o} href={`/courses/${o.id}`} footer={<span className="ml-auto text-xs text-muted">{o.studentCount} students{o.pendingCount ? ` · ${o.pendingCount} pending` : ''}</span>} />)}
          </div>
        ) : <Card><EmptyState icon={BookOpen} title={filter === 'PUBLISHED' ? 'No published courses' : filter === 'DRAFT' ? 'No drafts' : 'No archived courses'} action={filter !== 'ARCHIVED' && <Button onClick={() => setOpen(true)}>Create a course</Button>} /></Card>}
      </QueryView>
      {open && <NewCourseDialog onClose={() => setOpen(false)} />}
    </>
  );
}

interface CourseDef { id: string; code: string; title: string; department: string }
function NewCourseDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const me = useMe();
  const struct = useStructure();
  const defs = useQuery({ queryKey: ['course-defs'], queryFn: () => get<Page<CourseDef>>('/courses', { pageSize: 100 }) });
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [courseId, setCourseId] = useState('');
  const [def, setDef] = useState({ departmentId: me.data?.department?.id ?? '', code: '', title: '', credits: 3, courseType: 'THEORY' });
  const [semesterId, setSemesterId] = useState('');
  const [title, setTitle] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const sems = struct.data?.semesters ?? [];
  const sem = semesterId || sems.find((s) => s.isCurrent)?.id || '';
  const create = async () => {
    setBusy(true);
    setErrors({});
    try {
      let cid = courseId;
      if (mode === 'new') cid = (await post<{ id: string }>('/courses', def)).id;
      const chosen = mode === 'existing' ? defs.data?.items.find((c) => c.id === courseId) : null;
      const o = await post<{ id: string }>('/offerings', { courseId: cid, semesterId: sem, title: title || (chosen ? chosen.title : def.title) });
      router.push(`/courses/${o.id}/settings`);
    } catch (e) {
      setErrors((e as ApiError).fieldErrors ?? { _: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title="New course" description="Creates a draft for one semester. You become its owner." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={create} loading={busy} disabled={!sem || (mode === 'existing' ? !courseId : !def.code || !def.title || !def.departmentId)}>Create draft</Button></>}>
      <div className="space-y-4">
        {errors._ && <p role="alert" className="text-sm text-bad-600">{errors._}</p>}
        <Segmented label="Course source" value={mode} onChange={setMode} options={[{ value: 'existing', label: 'From syllabus list' }, { value: 'new', label: 'New subject' }]} />
        {mode === 'existing' ? (
          <Field label="Subject" htmlFor="nc-course" error={errors.courseId}>
            <Select id="nc-course" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Choose a subject…</option>
              {defs.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title} ({c.department})</option>)}
            </Select>
          </Field>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Department" htmlFor="nc-dept" error={errors.departmentId}><Select id="nc-dept" value={def.departmentId} onChange={(e) => setDef({ ...def, departmentId: e.target.value })}><option value="">Choose…</option>{struct.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Subject code" htmlFor="nc-code" error={errors.code}><Input id="nc-code" placeholder="e.g. 310243" value={def.code} onChange={(e) => setDef({ ...def, code: e.target.value })} /></Field>
            <Field label="Subject title" htmlFor="nc-title" className="sm:col-span-2" error={errors.title}><Input id="nc-title" value={def.title} onChange={(e) => setDef({ ...def, title: e.target.value })} /></Field>
            <Field label="Credits" htmlFor="nc-cr"><Input id="nc-cr" type="number" min={0} step="0.5" value={def.credits} onChange={(e) => setDef({ ...def, credits: Number(e.target.value) })} /></Field>
            <Field label="Type" htmlFor="nc-type"><Select id="nc-type" value={def.courseType} onChange={(e) => setDef({ ...def, courseType: e.target.value })}>{COURSE_TYPES.map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</option>)}</Select></Field>
          </div>
        )}
        <Field label="Semester" htmlFor="nc-sem"><Select id="nc-sem" value={sem} onChange={(e) => setSemesterId(e.target.value)}>{sems.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? ' (current)' : ''}</option>)}</Select></Field>
        <Field label="Course title shown to students" htmlFor="nc-otitle" hint="e.g. DBMS — TE COMP A. Defaults to the subject title."><Input id="nc-otitle" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
