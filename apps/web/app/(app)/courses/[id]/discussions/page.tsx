'use client';
import { ThreadList } from '@/components/comm/discussions';
import { useOffering } from '@/components/course/context';
export default function CourseDiscussions() {
  return <ThreadList offeringId={useOffering().id} />;
}
