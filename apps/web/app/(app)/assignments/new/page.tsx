'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AssignmentForm } from '@/components/assess/assignment-form';
import { Notice } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';

function Inner() {
  const offeringId = useSearchParams().get('offeringId');
  if (!offeringId) return <Notice tone="warn">Open a course and choose “New assignment” from its Assignments tab.</Notice>;
  return (
    <>
      <PageHeader crumbs={[{ label: 'Course', href: `/courses/${offeringId}/assignments` }, { label: 'New assignment' }]} title="New assignment" description="It is saved as a draft. Students see it only after you publish." />
      <AssignmentForm offeringId={offeringId} />
    </>
  );
}
export default function NewAssignment() {
  return <Suspense><Inner /></Suspense>;
}
