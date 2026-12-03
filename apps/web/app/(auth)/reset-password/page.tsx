'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { passwordSchema } from '@eduorbit/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { post } from '@/lib/api';

const schema = z.object({ password: passwordSchema, confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (v) => {
    try {
      await post('/auth/reset-password', { token, password: v.password });
      setDone(true);
    } catch (e) {
      setErr((e as Error).message);
    }
  });
  if (!token) return <Notice tone="bad" title="Missing reset token">Open the link from your email again, or request a new one.</Notice>;
  return done ? (
    <>
      <Notice tone="ok" title="Password updated">You’ve been signed out everywhere. Sign in with your new password.</Notice>
      <ButtonLink href="/login" className="mt-4 w-full justify-center">Go to sign in</ButtonLink>
    </>
  ) : (
    <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
      {err && <Notice tone="bad">{err}</Notice>}
      <Field label="New password" htmlFor="pw" hint="At least 8 characters with a letter and a number." error={formState.errors.password?.message}>
        <Input id="pw" type="password" autoComplete="new-password" {...register('password')} />
      </Field>
      <Field label="Confirm password" htmlFor="pw2" error={formState.errors.confirm?.message}>
        <Input id="pw2" type="password" autoComplete="new-password" {...register('confirm')} />
      </Field>
      <Button type="submit" className="w-full justify-center" loading={formState.isSubmitting}>Set new password</Button>
      <p className="text-center text-sm"><Link href="/forgot-password" className="text-brand-600 hover:underline">Request a new link</Link></p>
    </form>
  );
}
export default function ResetPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      <Suspense>
        <ResetForm />
      </Suspense>
    </>
  );
}
