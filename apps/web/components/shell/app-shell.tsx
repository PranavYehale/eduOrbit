'use client';
import * as DM from '@radix-ui/react-dropdown-menu';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronDown, CircleHelp, KeyRound, LogOut, Menu, UserRound, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, get, post } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/cn';
import { initials, relative } from '@/lib/format';
import { useMe } from '@/lib/hooks';
import type { Me } from '@/lib/types';
import { Logo } from '../ui/orbit';
import { Avatar } from '../ui/avatar';
import { Skeleton } from '../ui/feedback';
import { navFor, roleLabel } from './nav';

export function AppShell({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if ((me.error as ApiError | null)?.status === 401) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [me.error, path, router]);

  if (!me.data)
    return (
      <div className="flex min-h-screen">
        <div className="hidden w-64 bg-ink lg:block" />
        <div className="flex-1 space-y-4 p-8">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );

  return (
    <div className="min-h-screen lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <Sidebar me={me.data} open={open} onClose={() => setOpen(false)} />
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-white/90 px-3 backdrop-blur sm:px-6">
        <button className="grid h-9 w-9 place-items-center rounded-lg hover:bg-canvas lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
          <Menu className="h-5 w-5" />
        </button>
        <Link href={me.data.landing} className="flex items-center gap-2 lg:hidden">
          <Logo className="h-8 w-auto max-w-[150px]" variant="full" />
        </Link>
        <div className="ml-auto flex items-center gap-1">
          <Link href="/help" className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink" aria-label="Help">
            <CircleHelp className="h-5 w-5" />
          </Link>
          <NotificationBell />
          <ProfileMenu me={me.data} />
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
    </div>
  );
}

function Sidebar({ me, open, onClose }: { me: Me; open: boolean; onClose: () => void }) {
  const path = usePathname();
  const groups = navFor(me);
  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-ink/50 lg:hidden" onClick={onClose} aria-hidden />}
      <aside className={cn('fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-ink text-white transition-transform lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')} aria-label="Main navigation">
        <div className="flex h-14 items-center justify-between px-5">
          <Link href={me.landing} className="flex items-center gap-2.5">
            <Logo className="h-9 w-auto max-w-[170px]" variant="full" />
          </Link>
          <button className="grid h-8 w-8 place-items-center rounded-lg hover:bg-white/10 lg:hidden" onClick={onClose} aria-label="Close navigation">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mx-4 mb-3 mt-2 flex items-center gap-3 rounded-xl bg-white/[0.06] px-3 py-2.5">
          <Avatar fileId={me.avatarFileId} name={`${me.firstName} ${me.lastName}`} size="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{me.firstName} {me.lastName}</p>
            <p className="truncate text-xs text-brand-200">{roleLabel(me)}{me.department ? ` · ${me.department.code}` : ''}</p>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 pb-6">
          {groups.map((g) => (
            <div key={g.label} className="mt-4">
              <p className="px-2 pb-1 text-xs font-medium text-brand-200/70">{g.label}</p>
              <ul className="space-y-0.5">
                {g.items.map((it) => {
                  const on = path === it.href || (it.href !== '/' && path.startsWith(`${it.href}/`));
                  return (
                    <li key={it.href}>
                      <Link
                        href={it.href}
                        aria-current={on ? 'page' : undefined}
                        className={cn('relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors', on ? 'bg-white/[0.12] font-semibold text-white' : 'text-brand-100/85 hover:bg-white/[0.06] hover:text-white')}
                      >
                        {on && <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r bg-amber-500" aria-hidden />}
                        <it.icon className="h-4 w-4 shrink-0" aria-hidden />
                        {it.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}

interface Notif { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }
function NotificationBell() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications', 'bell'], queryFn: () => get<{ items: Notif[]; unread: number }>('/notifications', { pageSize: 8 }), refetchInterval: 60_000 });
  const unread = q.data?.unread ?? 0;
  const markAll = async () => {
    await post('/notifications/read', { ids: 'all' });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };
  return (
    <DM.Root>
      <DM.Trigger className="relative grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-ink">{unread > 9 ? '9+' : unread}</span>}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 w-[22rem] max-w-[calc(100vw-1rem)] rounded-xl border border-line bg-white shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && <button onClick={markAll} className="text-xs font-medium text-brand-600 hover:underline">Mark all read</button>}
          </div>
          <div className="max-h-96 overflow-y-auto py-1">
            {q.data?.items.length ? (
              q.data.items.map((n) => (
                <DM.Item key={n.id} asChild>
                  <Link href={n.link ?? '/notifications'} className="flex gap-3 px-4 py-2.5 outline-none hover:bg-canvas focus:bg-canvas">
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-amber-500')} aria-label={n.readAt ? undefined : 'Unread'} />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-snug">{n.title}</span>
                      {n.body && <span className="block truncate text-xs text-muted">{n.body}</span>}
                      <span className="block text-xs text-muted">{relative(n.createdAt)}</span>
                    </span>
                  </Link>
                </DM.Item>
              ))
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted">You’re all caught up.</p>
            )}
          </div>
          <Link href="/notifications" className="block border-t border-line px-4 py-2.5 text-center text-sm font-medium text-brand-600 hover:bg-canvas">View all</Link>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function ProfileMenu({ me }: { me: Me }) {
  const router = useRouter();
  const qc = useQueryClient();
  const logout = async () => {
    await post('/auth/logout').catch(() => undefined);
    qc.clear();
    router.replace('/login');
  };
  const item = 'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm outline-none hover:bg-canvas focus:bg-canvas';
  return (
    <DM.Root>
      <DM.Trigger className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-canvas" aria-label="Account menu">
        <Avatar fileId={me.avatarFileId} name={`${me.firstName} ${me.lastName}`} size="sm" />
        <ChevronDown className="hidden h-4 w-4 text-muted sm:block" />
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 w-56 rounded-xl border border-line bg-white p-1.5 shadow-pop">
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <Avatar fileId={me.avatarFileId} name={`${me.firstName} ${me.lastName}`} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{me.firstName} {me.lastName}</p>
              <p className="truncate text-xs text-muted">{me.email}</p>
            </div>
          </div>
          <DM.Separator className="my-1 h-px bg-line" />
          <DM.Item asChild><Link href="/profile" className={item}><UserRound className="h-4 w-4" />My profile</Link></DM.Item>
          <DM.Item asChild><Link href="/profile/security" className={item}><KeyRound className="h-4 w-4" />Password & sessions</Link></DM.Item>
          <DM.Item asChild><Link href="/help" className={item}><CircleHelp className="h-4 w-4" />Help</Link></DM.Item>
          <DM.Separator className="my-1 h-px bg-line" />
          <DM.Item onSelect={logout} className={cn(item, 'text-bad-600')}><LogOut className="h-4 w-4" />Sign out</DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
