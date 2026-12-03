'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { passwordSchema } from '@eduorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { Monitor } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge, QueryView } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { del, get, post } from '@/lib/api';
import { applyFieldErrors, useAction } from '@/lib/hooks';
import { fmtDateTime, relative } from '@/lib/format';

const schema = z.object({ currentPassword: z.string().min(1, 'Required'), newPassword: passwordSchema, confirm: z.string() }).refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
interface S { id: string; ip: string | null; userAgent: string | null; createdAt: string; lastSeenAt: string; current: boolean }

export default function Security() {
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => get<S[]>('/auth/sessions') });
  const revoke = useAction((id: string) => del(`/auth/sessions/${id}`), { success: 'Signed out of that device', invalidate: [['sessions']] });
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await post('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword });
      toast.success('Password changed. Other devices have been signed out.');
      form.reset();
      sessions.refetch();
    } catch (e) {
      if (!applyFieldErrors(e, form.setError)) toast.error((e as Error).message);
    }
  });
  return (
    <>
      <PageHeader crumbs={[{ label: 'My profile', href: '/profile' }, { label: 'Password & sessions' }]} title="Password & sessions" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Change password" />
          <CardBody>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <Field label="Current password" htmlFor="cp" error={form.formState.errors.currentPassword?.message}><Input id="cp" type="password" autoComplete="current-password" {...form.register('currentPassword')} /></Field>
              <Field label="New password" htmlFor="np" hint="At least 8 characters, with a letter and a number." error={form.formState.errors.newPassword?.message}><Input id="np" type="password" autoComplete="new-password" {...form.register('newPassword')} /></Field>
              <Field label="Confirm new password" htmlFor="np2" error={form.formState.errors.confirm?.message}><Input id="np2" type="password" autoComplete="new-password" {...form.register('confirm')} /></Field>
              <Button type="submit" loading={form.formState.isSubmitting}>Change password</Button>
            </form>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Where you’re signed in" />
          <QueryView q={sessions}>
            {(rows) => (
              <ul className="divide-y divide-line">
                {rows.map((s) => (
                  <li key={s.id} className="flex items-start gap-3 px-5 py-3">
                    <Monitor className="mt-0.5 h-4 w-4 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1 text-sm"><p className="truncate font-medium">{s.userAgent?.replace(/\(.*?\)/g, '').slice(0, 60) || 'Unknown device'}</p><p className="text-xs text-muted">{s.ip ?? 'Unknown IP'} · signed in {fmtDateTime(s.createdAt)} · active {relative(s.lastSeenAt)}</p></div>
                    {s.current ? <Badge tone="ok">This device</Badge> : <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)}>Sign out</Button>}
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Card>
      </div>
    </>
  );
}
