'use client';
import { Announcements } from '@/components/comm/announcements';
import { useOffering } from '@/components/course/context';
export default function CourseAnnouncements() {
  const o = useOffering();
  return <Announcements offeringId={o.id} canPost={o.access.canManage} />;
}
