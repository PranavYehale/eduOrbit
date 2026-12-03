import { Card, CardBody } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page';
import { BRAND } from '@/lib/brand';

const topics: { q: string; a: string; who: string }[] = [
  { who: 'Students', q: 'How do I join a course?', a: 'Open My courses and enter the 8-character class code your teacher shared. Courses in the catalog marked “Open enrollment” can be joined directly; “Approval required” courses send a request to the course owner.' },
  { who: 'Students', q: 'How do I submit an assignment?', a: 'Open the assignment, type your answer and/or upload files in the accepted formats, then choose Submit. You can save a draft first. After submitting you get a receipt code and a content fingerprint — keep them as proof of submission.' },
  { who: 'Students', q: 'Why can’t I see my marks?', a: 'Marks appear only after your teacher publishes them. If an assignment uses moderation, the HOD or course owner approves marks first.' },
  { who: 'Students', q: 'What does course progress mean?', a: 'It is the share of required, released activities you have completed — materials marked complete, assignments submitted, quizzes attempted and sessions attended. It is separate from your marks.' },
  { who: 'Students', q: 'What happens if my internet drops during a quiz?', a: 'Your answers are saved every few seconds and the timer runs on the server. Reopen the quiz to continue. If time runs out, your saved answers are submitted automatically.' },
  { who: 'Faculty', q: 'How do I create and publish an assignment?', a: 'In your course, open Assignments → New assignment. It is saved as a draft. Review it and choose Publish — enrolled students are notified.' },
  { who: 'Faculty', q: 'How does evaluation work?', a: 'Open Submissions, choose a student and enter marks per rubric criterion (or per question). Save a draft or Submit. Submitted evaluations are published to students in one step from the Submissions page. If moderation is on, the course owner or HOD approves first.' },
  { who: 'Faculty', q: 'How are internal marks calculated?', a: 'Each course can use an assessment scheme with components (e.g. Assignments 10, Unit tests 15). Each component averages the published results linked to it (or takes the best N), converts to a fraction and multiplies by its weight. The Internal marks tab shows the full working for every student.' },
  { who: 'Administrators', q: 'How do I add many students at once?', a: 'Admin → Users → Import CSV. Run the dry run first: every row is validated and nothing is created until all rows are valid. New users receive an email to set their password.' },
];

export default function Help() {
  return (
    <>
      <PageHeader title="Help" description={`Answers to common questions about ${BRAND.name}. For anything else, contact your college office.`} />
      <div className="max-w-3xl space-y-3">
        {topics.map((t) => (
          <Card key={t.q} as="div">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
                <span><span className="block text-xs text-muted">{t.who}</span><span className="font-semibold">{t.q}</span></span>
                <span className="text-muted transition-transform group-open:rotate-180" aria-hidden>▾</span>
              </summary>
              <CardBody className="border-t border-line pt-4 text-sm leading-relaxed">{t.a}</CardBody>
            </details>
          </Card>
        ))}
      </div>
    </>
  );
}
