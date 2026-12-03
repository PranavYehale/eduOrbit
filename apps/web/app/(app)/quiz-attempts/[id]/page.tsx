'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Flag, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AnswerView, QuestionInput } from '@/components/assess/question-input';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/dialog';
import { Badge, Notice, QueryView } from '@/components/ui/feedback';
import { ApiError, get, post, put } from '@/lib/api';
import { cn } from '@/lib/cn';
import { marks } from '@/lib/format';
import type { Question } from '@/lib/types';

interface AQ extends Question { answer: unknown; flagged: boolean; isCorrect?: boolean | null; awarded?: number | null }
interface At { id: string; quizId: string; title: string; instructions: string | null; status: string; deadlineAt: string; remainingSeconds: number; score: number | null; maxScore: number; resultsReleased: boolean; questions: AQ[] }

export default function AttemptPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['attempt', id], queryFn: () => get<At>(`/quiz-attempts/${id}`), refetchOnWindowFocus: false });
  return <QueryView q={q}>{(a) => (a.status === 'IN_PROGRESS' ? <Player a={a} /> : <Review a={a} />)}</QueryView>;
}

function Player({ a }: { a: At }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, unknown>>(() => Object.fromEntries(a.questions.map((x) => [x.id, x.answer])));
  const [flags, setFlags] = useState<Record<string, boolean>>(() => Object.fromEntries(a.questions.map((x) => [x.id, x.flagged])));
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  // Deadline from server-reported remaining time, so a wrong device clock can't extend it.
  const deadline = useRef(Date.now() + a.remainingSeconds * 1000);
  const [left, setLeft] = useState(a.remainingSeconds);
  const pending = useRef(new Map<string, { answer: unknown; flagged: boolean }>());
  const submitted = useRef(false);

  const flush = useCallback(async () => {
    const entries = [...pending.current.entries()];
    if (!entries.length) return true;
    setSaveState('saving');
    for (const [questionId, v] of entries) {
      try {
        await put(`/quiz-attempts/${a.id}/answers`, { questionId, ...v });
        pending.current.delete(questionId);
      } catch (e) {
        if ((e as ApiError).status === 409) { qc.invalidateQueries({ queryKey: ['attempt', a.id] }); return false; }
        setSaveState('offline');
        return false;
      }
    }
    setSaveState('saved');
    return true;
  }, [a.id, qc]);

  const submit = useCallback(async (auto = false) => {
    if (submitted.current) return;
    submitted.current = true;
    await flush();
    try {
      await post(`/quiz-attempts/${a.id}/submit`);
      if (auto) toast.info('Time is up — your quiz was submitted.');
    } catch (e) {
      if ((e as ApiError).status !== 409) { submitted.current = false; toast.error((e as Error).message); return; }
    }
    qc.invalidateQueries({ queryKey: ['attempt', a.id] });
    qc.invalidateQueries({ queryKey: ['quiz', a.quizId] });
  }, [a.id, a.quizId, flush, qc]);

  useEffect(() => {
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) submit(true);
    }, 1000);
    const saver = setInterval(() => void flush(), 4000);
    const onOnline = () => void flush();
    const onHide = () => { if (document.visibilityState === 'hidden') post(`/quiz-attempts/${a.id}/focus-loss`).catch(() => undefined); };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onHide);
    return () => { clearInterval(t); clearInterval(saver); window.removeEventListener('online', onOnline); document.removeEventListener('visibilitychange', onHide); };
  }, [a.id, flush, submit]);

  const setAnswer = (qid: string, v: unknown) => { setAnswers((x) => ({ ...x, [qid]: v })); pending.current.set(qid, { answer: v, flagged: flags[qid] ?? false }); setSaveState('saving'); };
  const toggleFlag = (qid: string) => { const f = !flags[qid]; setFlags((x) => ({ ...x, [qid]: f })); pending.current.set(qid, { answer: answers[qid] ?? null, flagged: f }); };
  const answered = (qid: string) => { const v = answers[qid]; return !(v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.values(v as object).some(Boolean))); };
  const cur = a.questions[idx];
  const mm = Math.floor(left / 60), ss = left % 60;
  const unanswered = a.questions.filter((x) => !answered(x.id)).length;

  return (
    <div className="mx-auto max-w-4xl">
      {confirm.node}
      <div className="sticky top-14 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-3 border-b border-line bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <h1 className="min-w-0 flex-1 truncate font-semibold">{a.title}</h1>
        <span className={cn('text-xs', saveState === 'offline' ? 'font-semibold text-bad-600' : 'text-muted')} role="status">{saveState === 'saved' ? 'All answers saved' : saveState === 'saving' ? 'Saving…' : 'Offline — answers will save when you reconnect'}</span>
        <span className={cn('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-lg font-bold tabular-nums', left < 60 ? 'bg-bad-50 text-bad-600' : left < 300 ? 'bg-amber-50 text-amber-700' : 'bg-brand-50 text-brand-700')} role="timer" aria-live={left < 60 ? 'assertive' : 'off'} aria-label={`${mm} minutes ${ss} seconds left`}>
          <Clock className="h-4 w-4" aria-hidden />{String(mm).padStart(2, '0')}:{String(ss).padStart(2, '0')}
        </span>
      </div>
      <div className="grid gap-6 md:grid-cols-[1fr_200px]">
        <div className="space-y-4">
          <QuestionInput q={cur} number={idx + 1} value={answers[cur.id]} onChange={(v) => setAnswer(cur.id, v)} />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>Previous</Button>
            <Button variant="ghost" onClick={() => toggleFlag(cur.id)}><Flag className={cn('h-4 w-4', flags[cur.id] && 'fill-amber-500 text-amber-500')} aria-hidden />{flags[cur.id] ? 'Unmark review' : 'Mark for review'}</Button>
            {idx < a.questions.length - 1 ? <Button className="ml-auto" onClick={() => setIdx(idx + 1)}>Next</Button> : <Button className="ml-auto" onClick={async () => (await confirm.ask({ title: 'Submit your quiz?', body: unanswered ? `${unanswered} question(s) are unanswered.` : 'You won’t be able to change your answers.', confirm: 'Submit quiz' })) && submit()}>Submit quiz</Button>}
          </div>
        </div>
        <nav aria-label="Questions" className="h-fit rounded-xl border border-line bg-white p-3">
          <p className="mb-2 text-xs font-semibold text-muted">Questions</p>
          <div className="grid grid-cols-5 gap-1.5">
            {a.questions.map((x, i) => (
              <button key={x.id} onClick={() => setIdx(i)} aria-current={i === idx ? 'step' : undefined} aria-label={`Question ${i + 1}${answered(x.id) ? ', answered' : ', not answered'}${flags[x.id] ? ', marked for review' : ''}`}
                className={cn('relative h-9 rounded-md border text-sm font-semibold tabular-nums', i === idx ? 'border-brand-600 ring-2 ring-brand-500/30' : 'border-line', answered(x.id) ? 'bg-brand-600 text-white' : 'bg-white text-ink')}>
                {i + 1}{flags[x.id] && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white" />}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-1 text-xs text-muted"><p><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand-600 align-middle" />Answered</p><p><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber-500 align-middle" />Marked for review</p></div>
          <Button size="sm" variant="secondary" className="mt-3 w-full justify-center" onClick={async () => (await confirm.ask({ title: 'Submit your quiz?', body: unanswered ? `${unanswered} question(s) are unanswered.` : undefined, confirm: 'Submit quiz' })) && submit()}>Submit</Button>
        </nav>
      </div>
    </div>
  );
}

function Review({ a }: { a: At }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">{a.title}</h1>
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-semibold">{a.status === 'AUTO_SUBMITTED' ? 'Submitted automatically when time ran out' : 'Submitted'}</p><p className="text-sm text-muted">{a.resultsReleased ? 'Results are available below.' : 'Your teacher will release results later. You’ll get a notification.'}</p></div>
          {a.score != null && <p className="text-3xl font-bold tabular-nums">{marks(a.score)}<span className="text-base font-medium text-muted"> / {marks(a.maxScore)}</span></p>}
        </CardBody>
      </Card>
      {a.resultsReleased ? a.questions.map((x) => (
        <Card key={x.id} className="p-4">
          <div className="flex items-start justify-between gap-3"><p className="text-sm font-medium">{x.number}. <span className="prose-plain">{x.prompt}</span></p>{x.isCorrect == null ? <Badge>Manual</Badge> : x.isCorrect ? <Badge tone="ok" icon={CheckCircle2}>{marks(x.awarded)}/{marks(x.marks)}</Badge> : <Badge tone="bad" icon={XCircle}>{marks(x.awarded)}/{marks(x.marks)}</Badge>}</div>
          <div className="mt-2 text-sm"><span className="text-muted">Your answer: </span><AnswerView q={x} value={x.answer} /></div>
          {x.correct !== undefined && x.isCorrect === false && <p className="mt-1 text-sm text-ok-600">Correct: {Array.isArray(x.correct) && x.type === 'MATCH' ? (x.matchLeft ?? []).map((l, i) => `${l} → ${(x.correct as string[])[i]}`).join('; ') : typeof x.correct === 'object' && x.correct && 'value' in (x.correct as object) ? String((x.correct as { value: number }).value) : Array.isArray(x.correct) ? (x.correct as string[]).map((c) => x.options?.find((o) => o.id === c)?.text ?? c).join(', ') : typeof x.correct === 'boolean' ? (x.correct ? 'True' : 'False') : x.options?.find((o) => o.id === x.correct)?.text ?? String(x.correct)}</p>}
        </Card>
      )) : <Notice tone="info">Answers are hidden until results are released.</Notice>}
      <p className="text-sm"><Link href={`/quizzes/${a.quizId}`} className="text-brand-600 hover:underline">Back to quiz</Link></p>
    </div>
  );
}
