'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { AssignmentList, type AsgRow } from '@/components/assess/assignment-list';
import { useOffering } from '@/components/course/context';
import { ButtonLink } from '@/components/ui/button';
import { QueryView } from '@/components/ui/feedback';
import { get } from '@/lib/api';

export default function CourseAssignments() {
  const o = useOffering();
  const q = useQuery({ queryKey: ['assignments', o.id], queryFn: () => get<AsgRow[]>(`/offerings/${o.id}/assignments`) });
  const staff = o.access.canManage || o.access.isOverseer || o.access.isEvaluator;
  return (
    <>
      {o.access.canManage && <div className="mb-4 flex justify-end"><ButtonLink href={`/assignments/new?offeringId=${o.id}`}><Plus className="h-4 w-4" aria-hidden />New assignment</ButtonLink></div>}
      <QueryView q={q}>{(rows) => <AssignmentList rows={rows} staff={staff} />}</QueryView>
    </>
  );
}
