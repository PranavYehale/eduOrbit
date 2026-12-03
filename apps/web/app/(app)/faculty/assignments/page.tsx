'use client';
import { useQuery } from '@tanstack/react-query';
import { AssignmentList, type AsgRow } from '@/components/assess/assignment-list';
import { QueryView } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page';
import { get } from '@/lib/api';

export default function FacultyAssignments() {
  const q = useQuery({ queryKey: ['assignments', 'teaching'], queryFn: () => get<AsgRow[]>('/assignments/teaching') });
  return (
    <>
      <PageHeader title="Assignments" description="Every assignment in the courses you teach or evaluate. Create new ones from a course’s Assignments tab." />
      <QueryView q={q}>{(rows) => <AssignmentList rows={rows} staff showCourse />}</QueryView>
    </>
  );
}
