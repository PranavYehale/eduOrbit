'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema } from '@eduorbit/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { post } from '@/lib/api';

export default function ForgotPage() {
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema) });
  const onSubmit = handleSubmit(async (v) => {
    try {
      await post('/auth/forgot-password', v);
      setDone(true);
    } catch (e) {
      setErr((e as Error).message);
    }
  });
  return (
    <>
      <h1 className="text-2xl font-bold">Reset your password</h1>
      <p className="mt-1 text-sm text-muted">We’ll email you a link that works for 30 minutes.</p>
      {done ? (
        <Notice tone="ok" className="mt-6" title="Check your email">
          If an account exists for that address, a reset link is on its way.
        </Notice>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {err && <Notice tone="bad">{err}</Notice>}
          <Field label="College email" htmlFor="email" error={formState.errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" autoFocus {...register('email')} />
          </Field>
          <Button type="submit" className="w-full justify-center" loading={formState.isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-medium text-brand-600 hover:underline">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
