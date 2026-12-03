'use client';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { AssignmentForm } from '@/components/assess/assignment-form';
import { QueryView } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { get } from '@/lib/api';
import type { Assignment } from '@/lib/types';

export default function EditAssignment() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['assignment', id], queryFn: () => get<Assignment>(`/assignments/${id}`) });
  return (
    <QueryView q={q}>
      {(a) => (
        <>
          <PageHeader crumbs={[{ label: a.offering.title, href: `/courses/${a.offering.id}/assignments` }, { label: a.title, href: `/assignments/${a.id}` }, { label: 'Edit' }]} title={`Edit: ${a.title}`} />
          <AssignmentForm offeringId={a.offeringId} existing={a} />
        </>
      )}
    </QueryView>
  );
}
