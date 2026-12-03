'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@eduorbit/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { post } from '@/lib/api';

type F = z.infer<typeof loginSchema>;
const DEMO = process.env.NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS === 'true';
const demoAccounts = [
  ['Student', 'student@demo.eduorbit.local'],
  ['Faculty / course owner', 'faculty@demo.eduorbit.local'],
  ['Evaluator', 'evaluator@demo.eduorbit.local'],
  ['HOD', 'hod.comp@demo.eduorbit.local'],
  ['College admin', 'admin@demo.eduorbit.local'],
];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, formState } = useForm<F>({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      const r = await post<{ landing: string }>('/auth/login', v);
      qc.clear();
      const next = params.get('next');
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : r.landing);
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <>
      <h1 className="text-2xl font-bold">Sign in</h1>
      <p className="mt-1 text-sm text-muted">Use your college email, registration number or employee ID.</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        {error && <Notice tone="bad">{error}</Notice>}
        <Field label="Email or ID" htmlFor="identifier" error={formState.errors.identifier?.message}>
          <Input id="identifier" autoComplete="username" autoFocus invalid={!!formState.errors.identifier} {...register('identifier')} />
        </Field>
        <Field label="Password" htmlFor="password" error={formState.errors.password?.message}>
          <div className="relative">
            <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="pr-10" invalid={!!formState.errors.password} {...register('password')} />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <Button type="submit" className="w-full justify-center" loading={formState.isSubmitting}>
          Sign in
        </Button>
        <p className="text-center text-sm">
          <Link href="/forgot-password" className="font-medium text-brand-600 hover:underline">
            Forgot password?
          </Link>
        </p>
      </form>
      {DEMO && (
        <details className="mt-8 rounded-lg border border-line bg-white p-3 text-sm">
          <summary className="cursor-pointer font-medium">Demo accounts (local development)</summary>
          <p className="mt-2 text-xs text-muted">Password for all: EduOrbit@2026</p>
          <ul className="mt-2 space-y-1">
            {demoAccounts.map(([role, email]) => (
              <li key={email}>
                <button type="button" className="text-left text-brand-600 hover:underline" onClick={() => { setValue('identifier', email); setValue('password', 'EduOrbit@2026'); }}>
                  {role}
                </button>
                <span className="ml-2 text-xs text-muted">{email}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
