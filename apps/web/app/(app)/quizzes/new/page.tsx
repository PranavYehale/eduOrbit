'use client';
import { quizSchema } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { newQuestion, QuestionBuilder, toPayload, type QDraft } from '@/components/assess/question-builder';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { ApiError, get, post } from '@/lib/api';
import { fromLocalInput, toLocalInput } from '@/lib/format';
import type { OfferingDetail, Scheme } from '@/lib/types';

function Builder() {
  const offeringId = useSearchParams().get('offeringId') ?? '';
  const router = useRouter();
  const off = useQuery({ queryKey: ['offering', offeringId], queryFn: () => get<OfferingDetail>(`/offerings/${offeringId}`), enabled: !!offeringId });
  const schemes = useQuery({ queryKey: ['schemes', 'all'], queryFn: () => get<Scheme[]>('/assessment-schemes', { all: true }) });
  const scheme = schemes.data?.find((s) => s.id === off.data?.assessmentSchemeId);
  const start = new Date(Date.now() + 86400000); start.setUTCHours(4, 30, 0, 0);
  const [f, setF] = useState({ title: '', instructions: 'Read every question carefully. Your answers are saved automatically. The quiz submits itself when time runs out.', durationMinutes: 20, startAt: start.toISOString() as string | null, endAt: new Date(start.getTime() + 2 * 3600000).toISOString() as string | null, maxAttempts: 1, shuffleQuestions: true, shuffleOptions: true, showResultsImmediately: false, assessmentComponentId: '' });
  const [qs, setQs] = useState<QDraft[]>([newQuestion()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const body = { ...f, assessmentComponentId: f.assessmentComponentId || null, questions: qs.map(toPayload) };
    const c = quizSchema.safeParse(body);
    if (!c.success) { const fe: Record<string, string> = {}; for (const i of c.error.issues) fe[i.path.join('.')] ??= i.message; setErrors(fe); toast.error('Please correct the highlighted fields'); return; }
    setBusy(true);
    try {
      const r = await post<{ id: string }>(`/offerings/${offeringId}/quizzes`, body);
      toast.success('Quiz saved as a draft');
      router.push(`/quizzes/${r.id}`);
    } catch (e) { setErrors((e as ApiError).fieldErrors ?? {}); toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader crumbs={[{ label: off.data?.title ?? 'Course', href: `/courses/${offeringId}/quizzes` }, { label: 'New quiz' }]} title="New quiz" description="Timed, auto-saved and graded on the server. Written questions are marked manually." />
      <div className="space-y-6">
        <Card>
          <CardHeader title="Settings" />
          <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Title" htmlFor="qz-t" className="sm:col-span-2 lg:col-span-3" error={errors.title}><Input id="qz-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="Instructions" htmlFor="qz-i" className="sm:col-span-2 lg:col-span-3"><Textarea id="qz-i" rows={3} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
            <Field label="Opens (IST)" htmlFor="qz-s"><Input id="qz-s" type="datetime-local" value={toLocalInput(f.startAt)} onChange={(e) => setF({ ...f, startAt: fromLocalInput(e.target.value) })} /></Field>
            <Field label="Closes (IST)" htmlFor="qz-e" error={errors.endAt}><Input id="qz-e" type="datetime-local" value={toLocalInput(f.endAt)} onChange={(e) => setF({ ...f, endAt: fromLocalInput(e.target.value) })} /></Field>
            <Field label="Time limit (minutes)" htmlFor="qz-d"><Input id="qz-d" type="number" min={1} value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: Number(e.target.value) })} /></Field>
            <Field label="Attempts" htmlFor="qz-a"><Input id="qz-a" type="number" min={1} max={10} value={f.maxAttempts} onChange={(e) => setF({ ...f, maxAttempts: Number(e.target.value) })} /></Field>
            <Field label="Internal assessment component" htmlFor="qz-c"><Select id="qz-c" disabled={!scheme} value={f.assessmentComponentId} onChange={(e) => setF({ ...f, assessmentComponentId: e.target.value })}><option value="">Not counted</option>{scheme?.components.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <div className="space-y-2 sm:col-span-2 lg:col-span-3">
              <Checkbox label="Shuffle question order for each student" checked={f.shuffleQuestions} onChange={(e) => setF({ ...f, shuffleQuestions: e.target.checked })} />
              <Checkbox label="Shuffle answer options" checked={f.shuffleOptions} onChange={(e) => setF({ ...f, shuffleOptions: e.target.checked })} />
              <Checkbox label="Show score and correct answers right after submission" description="Otherwise results stay hidden until you release them." checked={f.showResultsImmediately} onChange={(e) => setF({ ...f, showResultsImmediately: e.target.checked })} />
            </div>
          </CardBody>
        </Card>
        <Card><CardHeader title="Questions" /><CardBody><QuestionBuilder items={qs} onChange={setQs} errors={errors} /></CardBody></Card>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => router.back()}>Cancel</Button><Button loading={busy} onClick={save}>Save draft</Button></div>
      </div>
    </>
  );
}
export default function NewQuiz() {
  return <Suspense><Builder /></Suspense>;
}
