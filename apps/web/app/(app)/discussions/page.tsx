'use client';
import { ThreadList } from '@/components/comm/discussions';
import { PageHeader } from '@/components/ui/page';
export default function Discussions() {
  return (
    <>
      <PageHeader title="Discussion forum" description="Questions and answers from all your courses." />
      <ThreadList />
    </>
  );
}
