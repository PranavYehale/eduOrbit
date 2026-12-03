'use client';
import { PERMISSIONS } from '@eduorbit/shared';
import { Announcements } from '@/components/comm/announcements';
import { PageHeader } from '@/components/ui/page';
import { can, useMe } from '@/lib/hooks';
export default function AllAnnouncements() {
  const me = useMe();
  return (
    <>
      <PageHeader title="Announcements" description="Notices from your college and every course you’re part of." />
      <Announcements canPost={can(me.data, PERMISSIONS.ANNOUNCEMENTS_INSTITUTION)} institution />
    </>
  );
}
