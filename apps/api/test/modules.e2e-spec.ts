import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { createDb, createPool } from '../src/db/client';
import { DB } from '../src/db/db.module';
import type { Db } from '../src/db/client';
import { FilesService } from '../src/files/files.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { QuizzesService } from '../src/quizzes/quizzes.service';
import { runAll } from '../src/worker/jobs';
import { bootApp, Client, emails, login, PDF, resetDatabase, Seed } from './helpers';

jest.setTimeout(60_000);

let app: INestApplication;
let seed: Seed;
let student: Client, student2: Client, faculty: Client, faculty2: Client, admin: Client, hod: Client;
const pool = () => createPool(process.env.DATABASE_URL);

beforeAll(async () => {
  seed = await resetDatabase();
  app = await bootApp();
  [student, student2, faculty, faculty2, admin, hod] = await Promise.all([
    login(app, emails.student),
    login(app, emails.student2),
    login(app, emails.faculty),
    login(app, emails.faculty2),
    login(app, emails.admin),
    login(app, emails.hod),
  ]);
});
afterAll(async () => app?.close());

describe('Authentication', () => {
  const http = () => request(app.getHttpServer());
  it('rejects invalid credentials with a generic message', async () => {
    const r = await http().post('/api/v1/auth/login').send({ identifier: emails.student, password: 'wrong-password1' }).expect(401);
    expect(r.body.message).toBe('Incorrect email/ID or password');
    const unknown = await http().post('/api/v1/auth/login').send({ identifier: 'nobody@x.y', password: 'wrong-password1' }).expect(401);
    expect(unknown.body.message).toBe(r.body.message);
  });
  it('accepts the registration number as identifier and returns the role landing page', async () => {
    const r = await http().post('/api/v1/auth/login').send({ identifier: 'SIT2024COMP021', password: 'EduOrbit@2026' }).expect(200);
    expect(r.body.landing).toBe('/student/dashboard');
    const cookies = r.headers['set-cookie'];
    const cookieStr = Array.isArray(cookies) ? cookies.join(';') : String(cookies);
    expect(cookieStr).toMatch(/eo_session=.*HttpOnly/);
  });
  it('locks the account after 5 consecutive failures', async () => {
    for (let i = 0; i < 5; i++) await http().post('/api/v1/auth/login').send({ identifier: 'kabir.mane@demo.eduorbit.local', password: 'bad-password1' });
    const r = await http().post('/api/v1/auth/login').send({ identifier: 'kabir.mane@demo.eduorbit.local', password: 'EduOrbit@2026' }).expect(401);
    expect(r.body.message).toMatch(/Too many failed attempts/);
  });
  it('resets a password with a single-use emailed token and revokes old sessions', async () => {
    const victim = await login(app, 'anika.deshpande@demo.eduorbit.local');
    await http().post('/api/v1/auth/forgot-password').send({ email: 'anika.deshpande@demo.eduorbit.local' }).expect(200);
    await http().post('/api/v1/auth/forgot-password').send({ email: 'unknown@demo.eduorbit.local' }).expect(200);
    const p = pool();
    const rows = (await createDb(p).execute<{ body: string }>(sql`select body from email_outbox where "to" = 'anika.deshpande@demo.eduorbit.local' order by created_at desc limit 1`)).rows;
    await p.end();
    const token = decodeURIComponent(/token=([^\s]+)/.exec(rows[0].body)![1]);
    await http().post('/api/v1/auth/reset-password').send({ token, password: 'weak' }).expect(400);
    await http().post('/api/v1/auth/reset-password').send({ token, password: 'NewPassw0rd!' }).expect(200);
    await http().post('/api/v1/auth/reset-password').send({ token, password: 'Another1pass' }).expect(400);
    await victim.get('/auth/me').expect(401);
    await login(app, 'anika.deshpande@demo.eduorbit.local', 'NewPassw0rd!');
  });
  it('changes password (requires current) and logs out', async () => {
    const c = await login(app, 'reyansh.more@demo.eduorbit.local');
    await c.post('/auth/change-password', { currentPassword: 'nope', newPassword: 'Changed123x' }).expect(400);
    await c.post('/auth/change-password', { currentPassword: 'EduOrbit@2026', newPassword: 'Changed123x' }).expect(200);
    await c.post('/auth/logout').expect(200);
    await c.get('/auth/me').expect(401);
  });
  it('profile: students cannot change their registration number', async () => {
    const r = await student.patch('/auth/profile', { firstName: 'Aarav', lastName: 'Sharma', phone: '+91 98765 43210', registrationNo: 'HACK' }).expect(200);
    expect(r.body.registrationNo).toBe('SIT2024COMP021');
    expect(r.body.phone).toBe('+91 98765 43210');
  });
});

describe('Enrollment', () => {
  let newCourseId: string;
  it('faculty creates a course offering (becomes owner) and generates a join code', async () => {
    const struct = await admin.get('/academic/structure').expect(200);
    const sem = struct.body.semesters.find((s: { isCurrent: boolean }) => s.isCurrent);
    const course = await faculty.post('/courses', { departmentId: struct.body.departments[0].id, code: '310250', title: 'Computer Networks', credits: 3 }).expect(201);
    const o = await faculty.post('/offerings', { courseId: course.body.id, semesterId: sem.id, title: 'CN — TE A', enrollmentMode: 'CODE_ONLY' }).expect(201);
    newCourseId = o.body.id;
    const detail = await faculty.get(`/offerings/${newCourseId}`).expect(200);
    expect(detail.body.access.canAdminister).toBe(true);
    await faculty2.post(`/offerings/${newCourseId}/join-code`, { expiresInDays: 7 }).expect(404);
    const code = await faculty.post(`/offerings/${newCourseId}/join-code`, { expiresInDays: 7 }).expect(200);
    expect(code.body.joinCode).toMatch(/^[A-Z0-9]{8}$/);
    // Draft course cannot be joined yet.
    await student.post('/enrollments/join', { code: code.body.joinCode }).expect(400);
    await faculty.post(`/offerings/${newCourseId}/publish`).expect(200);
    const j = await student.post('/enrollments/join', { code: code.body.joinCode }).expect(200);
    expect(j.body.status).toBe('ACTIVE');
    const again = await student.post('/enrollments/join', { code: code.body.joinCode }).expect(200);
    expect(again.body.alreadyEnrolled).toBe(true);
    await student.post('/enrollments/join', { code: 'ZZZZZZZZ' }).expect(400);
    await faculty.post('/enrollments/join', { code: code.body.joinCode }).expect(403);
  });
  it('expired codes are refused; revoked codes stop working', async () => {
    const p = pool();
    await createDb(p).execute(sql`update course_offerings set join_code_expires_at = now() - interval '1 day' where id = ${newCourseId}`);
    await p.end();
    const d = await faculty.get(`/offerings/${newCourseId}`).expect(200);
    const r = await student2.post('/enrollments/join', { code: d.body.joinCode }).expect(400);
    expect(r.body.message).toMatch(/expired/);
    await faculty.delete(`/offerings/${newCourseId}/join-code`).expect(200);
  });
  it('OPEN catalog courses enroll immediately; APPROVAL courses go to PENDING until approved', async () => {
    const cat = await student2.get('/offerings/catalog').expect(200);
    const open = cat.body.items.find((c: { enrollmentMode: string }) => c.enrollmentMode === 'OPEN');
    const appr = cat.body.items.find((c: { enrollmentMode: string }) => c.enrollmentMode === 'APPROVAL');
    expect(open.joinCode).toBeUndefined();
    expect((await student2.post(`/offerings/${open.id}/enroll-request`).expect(200)).body.status).toBe('ACTIVE');
    expect((await student2.post(`/offerings/${appr.id}/enroll-request`).expect(200)).body.status).toBe('PENDING');
    await student2.get(`/offerings/${appr.id}/content`).expect(403);
    const roster = await faculty2.get(`/offerings/${appr.id}/students?status=PENDING`).expect(200);
    const enr = roster.body.items[0];
    await student2.patch(`/offerings/${appr.id}/enrollments/${enr.enrollmentId}`, { status: 'ACTIVE' }).expect(403);
    await faculty2.patch(`/offerings/${appr.id}/enrollments/${enr.enrollmentId}`, { status: 'ACTIVE' }).expect(200);
    await student2.get(`/offerings/${appr.id}/content`).expect(200);
  });
  it('owner bulk-enrolls by email / registration number with per-row results', async () => {
    const r = await faculty.post(`/offerings/${newCourseId}/students`, { identifiers: ['diya.kale@demo.eduorbit.local', 'SIT2024COMP023', 'missing@x.y', emails.faculty2, emails.student] }).expect(200);
    expect(r.body.results.map((x: { result: string }) => x.result)).toEqual(['enrolled', 'enrolled', 'not_found', 'not_a_student', 'already_enrolled']);
  });
});

describe('Course content', () => {
  it('manages units & materials; unreleased materials are hidden from students; completion is tracked', async () => {
    // Faculty who is not on this course's staff does not even learn that it exists.
    await faculty.post(`/offerings/${seed.oDs.id}/units`, { title: 'Unit IV — Visualisation' }).expect(404);
    const u = await faculty2.post(`/offerings/${seed.oDs.id}/units`, { title: 'Unit IV — Visualisation' }).expect(201);
    const up = await faculty2.upload('/files', { purpose: 'MATERIAL', offeringId: seed.oDs.id }, { name: 'charts.pdf', content: PDF }).expect(201);
    await faculty2.post(`/offerings/${seed.oDs.id}/materials`, { unitId: u.body.id, title: 'Charts handout', kind: 'FILE', fileId: up.body.id, isDownloadable: false }).expect(201);
    await faculty2.post(`/offerings/${seed.oDs.id}/materials`, { unitId: u.body.id, title: 'Future reading', kind: 'LINK', url: 'https://example.org/future', releaseAt: new Date(Date.now() + 5 * 86400000).toISOString() }).expect(201);
    await faculty2.post(`/offerings/${seed.oDs.id}/materials`, { title: 'Bad', kind: 'LINK' }).expect(400);
    const c = await student.get(`/offerings/${seed.oDs.id}/content`).expect(200);
    const unitOut = c.body.units.find((x: { id: string }) => x.id === u.body.id);
    const future = unitOut.materials.find((m: { title: string }) => m.title === 'Future reading');
    expect(future.locked).toBe(true);
    expect(future.url).toBeNull();
    const handout = unitOut.materials.find((m: { title: string }) => m.title === 'Charts handout');
    await student.get(`/files/${handout.file.id}/url?disposition=attachment`).expect(403);
    await student.get(`/files/${handout.file.id}/url?disposition=inline`).expect(200);
    await student.post(`/materials/${future.id}/complete`).expect(400);
    const before = (await student.get(`/offerings/${seed.oDs.id}`).expect(200)).body.progress;
    await student.post(`/materials/${handout.id}/complete`).expect(200);
    const after = (await student.get(`/offerings/${seed.oDs.id}`).expect(200)).body.progress;
    expect(after.done).toBe(before.done + 1);
    expect(after.total).toBe(before.total);
    await faculty2.post(`/materials/${handout.id}/complete`).expect(403);
  });
});

describe('Assignments: late policy, return & resubmission', () => {
  let asgId: string;
  it('late policy DISALLOW blocks submissions after the deadline', async () => {
    const past = new Date(Date.now() - 3600_000).toISOString();
    const a = await faculty.post(`/offerings/${seed.oDbms.id}/assignments`, { title: 'Closed already', maxMarks: 5, dueAt: past, latePolicy: 'DISALLOW', allowFileUpload: false }).expect(201);
    await faculty.post(`/assignments/${a.body.id}/publish`).expect(200);
    const r = await student.post(`/assignments/${a.body.id}/my-submission/submit`, { textAnswer: 'answer' }).expect(400);
    expect(r.body.message).toMatch(/late submissions are not accepted/);
  });
  it('late (allowed with penalty) submissions are flagged and penalised at evaluation', async () => {
    const past = new Date(Date.now() - 3600_000).toISOString();
    const a = await faculty.post(`/offerings/${seed.oDbms.id}/assignments`, { title: 'Late allowed', maxMarks: 10, dueAt: past, latePolicy: 'ALLOW_WITH_PENALTY', latePenaltyPercent: 20, allowFileUpload: false, maxAttempts: 1 }).expect(201);
    asgId = a.body.id;
    await faculty.post(`/assignments/${asgId}/publish`).expect(200);
    const s = await student.post(`/assignments/${asgId}/my-submission/submit`, { textAnswer: 'my essay' }).expect(200);
    expect(s.body.status).toBe('SUBMITTED_LATE');
    expect(s.body.receipt.isLate).toBe(true);
    const ev = await faculty.put(`/submissions/${s.body.submissionId}/evaluation`, { awardedMarks: 8, feedback: 'ok' }).expect(200);
    expect(ev.body.latePenalty).toBe(1.6);
    expect(ev.body.finalMarks).toBe(6.4);
  });
  it('returned work can be resubmitted once, keeping the earlier attempt', async () => {
    const list = await faculty.get(`/assignments/${asgId}/submissions`).expect(200);
    const sid = list.body.items.find((i: { submissionId: string | null }) => i.submissionId).submissionId;
    await faculty.post(`/submissions/${sid}/return`, { note: 'Please add references.' }).expect(200);
    const mine = await student.get(`/assignments/${asgId}/my-submission`).expect(200);
    expect(mine.body.status).toBe('RETURNED');
    expect(mine.body.returnNote).toMatch(/references/);
    expect(mine.body.eligibility.canSubmit).toBe(true);
    const r2 = await student.post(`/assignments/${asgId}/my-submission/submit`, { textAnswer: 'my essay + references' }).expect(200);
    expect(r2.body.status).toBe('RESUBMITTED');
    const hist = await student.get(`/assignments/${asgId}/my-submission`).expect(200);
    expect(hist.body.attempts.map((a: { attemptNo: number }) => a.attemptNo)).toEqual([1, 2]);
    await student.post(`/assignments/${asgId}/my-submission/submit`, { textAnswer: 'third' }).expect(400);
  });
  it('structural fields are locked once students have submitted', async () => {
    await faculty.patch(`/assignments/${asgId}`, { maxMarks: 20 }).expect(409);
    const r = await faculty.patch(`/assignments/${asgId}`, { instructions: 'Clarified wording' });
    if (r.status !== 200) console.log(JSON.stringify(r.body));
    expect(r.status).toBe(200);
  });
  it('objective question sets are auto-graded into a draft evaluation', async () => {
    const a = await faculty.get(`/assignments/${seed.quizAsg.id}`).expect(200);
    const q = a.body.questions;
    const answers = { [q[0].id]: 'b', [q[1].id]: ['a', 'b'], [q[2].id]: true, [q[3].id]: 'Super Key', [q[4].id]: { 0: 'Cannot add data without other data', 1: 'Losing unrelated data on delete', 2: 'wrong' } };
    const s = await student.post(`/assignments/${seed.quizAsg.id}/my-submission/submit`, { answers }).expect(200);
    const d = await faculty.get(`/submissions/${s.body.submissionId}`).expect(200);
    const att = d.body.attempts[0];
    expect(att.autoScore).toBe(4);
    expect(att.needsManual).toBe(false);
    expect(att.evaluation.status).toBe('DRAFT');
    expect(att.evaluation.finalMarks).toBe(4);
  });
});

describe('Quizzes', () => {
  let quizId: string;
  let attemptId: string;
  it('faculty creates and publishes a timed quiz', async () => {
    const now = Date.now();
    const q = await faculty
      .post(`/offerings/${seed.oDbms.id}/quizzes`, {
        title: 'SQL basics quiz', durationMinutes: 10, startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 3600_000).toISOString(), maxAttempts: 1, showResultsImmediately: false,
        questions: [
          { type: 'MCQ_SINGLE', prompt: 'Which clause filters groups?', options: [{ id: 'a', text: 'WHERE' }, { id: 'b', text: 'HAVING' }], correct: 'b', marks: 2, negativeMarks: 0.5 },
          { type: 'TRUE_FALSE', prompt: 'A primary key may be NULL.', correct: false, marks: 1 },
          { type: 'NUMERIC', prompt: 'How many rows does a CROSS JOIN of 3 and 4 rows produce?', correct: { value: 12 }, marks: 1 },
        ],
      })
      .expect(201);
    quizId = q.body.id;
    await student.get(`/quizzes/${quizId}`).expect(404);
    await faculty.post(`/quizzes/${quizId}/publish`).expect(200);
  });
  it('student attempts with autosave; the server grades; results hidden until released', async () => {
    const start = await student.post(`/quizzes/${quizId}/attempts`).expect(200);
    attemptId = start.body.attemptId;
    const again = await student.post(`/quizzes/${quizId}/attempts`).expect(200);
    expect(again.body).toEqual({ attemptId, resumed: true });
    const at = await student.get(`/quiz-attempts/${attemptId}`).expect(200);
    expect(at.body.remainingSeconds).toBeGreaterThan(500);
    expect(at.body.questions[0]).not.toHaveProperty('correct');
    const byPrompt = (s: string) => at.body.questions.find((x: { prompt: string }) => x.prompt.startsWith(s)).id;
    await student.put(`/quiz-attempts/${attemptId}/answers`, { questionId: byPrompt('Which'), answer: 'a' }).expect(200);
    await student.put(`/quiz-attempts/${attemptId}/answers`, { questionId: byPrompt('Which'), answer: 'b', flagged: true }).expect(200);
    await student.put(`/quiz-attempts/${attemptId}/answers`, { questionId: byPrompt('A primary'), answer: false }).expect(200);
    await student.put(`/quiz-attempts/${attemptId}/answers`, { questionId: byPrompt('How many'), answer: '12' }).expect(200);
    await student2.get(`/quiz-attempts/${attemptId}`).expect(404);
    const done = await student.post(`/quiz-attempts/${attemptId}/submit`).expect(200);
    expect(done.body.status).toBe('SUBMITTED');
    expect(done.body.score).toBeNull();
    await student.put(`/quiz-attempts/${attemptId}/answers`, { questionId: byPrompt('Which'), answer: 'a' }).expect(409);
    await student.post(`/quizzes/${quizId}/attempts`).expect(400);
  });
  it('faculty sees results and releases them', async () => {
    const r = await faculty.get(`/quizzes/${quizId}/results`).expect(200);
    expect(r.body[0].score).toBe(4);
    await faculty.post(`/quizzes/${quizId}/release-results`).expect(200);
    const at = await student.get(`/quiz-attempts/${attemptId}`).expect(200);
    expect(at.body.score).toBe(4);
    expect(at.body.questions.every((q: { isCorrect: boolean }) => q.isCorrect)).toBe(true);
  });
  it('expired in-progress attempts are auto-submitted by the sweep', async () => {
    const start = await student2.post(`/quizzes/${quizId}/attempts`).expect(200);
    const p = pool();
    await createDb(p).execute(sql`update quiz_attempts set deadline_at = now() - interval '5 minutes' where id = ${start.body.attemptId}`);
    await p.end();
    const at = await student2.get(`/quiz-attempts/${start.body.attemptId}`).expect(200);
    expect(at.body.status).toBe('AUTO_SUBMITTED');
  });
});

describe('Communication, calendar, discussions, reviews, certificates', () => {
  it('announcements: course posts reach enrolled students; institution posts need permission', async () => {
    await faculty.post('/announcements', { title: 'Institution wide', body: 'x' }).expect(403);
    await faculty.post('/announcements', { offeringId: seed.oDaa.id, title: 'Lab moved to Friday', body: 'Room 204' }).expect(201);
    await admin.post('/announcements', { title: 'Campus closed Monday', body: 'Holiday', audience: 'STUDENTS' }).expect(201);
    const list = await student.get('/announcements').expect(200);
    expect(list.body.map((a: { title: string }) => a.title)).toEqual(expect.arrayContaining(['Lab moved to Friday', 'Campus closed Monday']));
    const n = await student.get('/notifications?unread=true').expect(200);
    expect(n.body.unread).toBeGreaterThan(0);
    await student.post('/notifications/read', { ids: 'all' }).expect(201);
    expect((await student.get('/notifications').expect(200)).body.unread).toBe(0);
  });
  it('calendar merges deadlines, sessions, institution events and personal reminders', async () => {
    const from = new Date(Date.now() - 30 * 86400000).toISOString();
    const to = new Date(Date.now() + 30 * 86400000).toISOString();
    await student.post('/calendar/events', { title: 'Study group', type: 'HOLIDAY', startAt: new Date().toISOString(), endAt: new Date(Date.now() + 3600_000).toISOString() }).expect(201);
    const cal = await student.get(`/calendar?from=${from}&to=${to}`).expect(200);
    const types = new Set(cal.body.map((e: { type: string }) => e.type));
    for (const t of ['DEADLINE', 'HOLIDAY', 'PERSONAL', 'LECTURE', 'WEBINAR', 'EXAM']) expect(types.has(t)).toBe(true);
    // Non-admins can only create personal reminders even if they ask for another type.
    expect(cal.body.find((e: { title: string }) => e.title === 'Study group').type).toBe('PERSONAL');
    const other = await student2.get(`/calendar?from=${from}&to=${to}`).expect(200);
    expect(other.body.some((e: { title: string }) => e.title === 'Study group')).toBe(false);
  });
  it('sessions: faculty records attendance which feeds progress', async () => {
    const list = await faculty.get(`/offerings/${seed.oDaa.id}/sessions`).expect(200);
    const upcoming = list.body.find((s: { status: string }) => s.status === 'SCHEDULED');
    await student.put(`/sessions/${upcoming.id}/attendance`, { attendedUserIds: [] }).expect(403);
    await faculty.put(`/sessions/${upcoming.id}/attendance`, { attendedUserIds: [seed.students[0].id] }).expect(200);
    const mine = await student.get(`/offerings/${seed.oDaa.id}/sessions`).expect(200);
    expect(mine.body.find((s: { id: string }) => s.id === upcoming.id).attended).toBe(true);
  });
  it('discussions: students post, staff accept answers and moderate', async () => {
    const t = await student.post('/discussions', { offeringId: seed.oDaa.id, title: 'Recursion depth for n=12?', body: 'Stack overflow?' }).expect(201);
    const p = await faculty.post(`/discussions/${t.body.id}/posts`, { body: 'Use the iterative version.' }).expect(201);
    await student.post(`/discussions/${t.body.id}/accept`, { postId: p.body.id }).expect(403);
    await faculty.post(`/discussions/${t.body.id}/accept`, { postId: p.body.id }).expect(200);
    const spam = await student2.post(`/discussions/${t.body.id}/posts`, { body: '<script>alert(1)</script>' }).expect(201);
    await student.post(`/discussion-posts/${spam.body.id}/report`).expect(200);
    await faculty.post(`/discussion-posts/${spam.body.id}/hide`).expect(200);
    const view = await student.get(`/discussions/${t.body.id}`).expect(200);
    expect(view.body.posts.find((x: { accepted: boolean }) => x.accepted).authorIsStaff).toBe(true);
    expect(view.body.posts.some((x: { body: string }) => x.body.includes('<script>'))).toBe(false);
    await request(app.getHttpServer()).get(`/api/v1/discussions/${t.body.id}`).expect(401);
  });
  it('reviews: enrolled students only, one per student (editable)', async () => {
    await faculty.put(`/offerings/${seed.oDaa.id}/reviews/me`, { rating: 5, title: 'Great' }).expect(403);
    await student.put(`/offerings/${seed.oDaa.id}/reviews/me`, { rating: 6, title: 'Great' }).expect(400);
    await student.put(`/offerings/${seed.oDaa.id}/reviews/me`, { rating: 4, title: 'Useful labs', body: 'More examples please' }).expect(200);
    await student.put(`/offerings/${seed.oDaa.id}/reviews/me`, { rating: 5, title: 'Useful labs (updated)' }).expect(200);
    const r = await student.get(`/offerings/${seed.oDaa.id}/reviews`).expect(200);
    expect(r.body.reviews.filter((x: { isMine: boolean }) => x.isMine)).toHaveLength(1);
    expect(r.body.aggregate.average).toBeNull(); // only 2 reviews < threshold of 3
  });
  it('certificates: issued only when the configurable threshold is met; publicly verifiable', async () => {
    const st = await student.get(`/offerings/${seed.oDs.id}/certificate`).expect(200);
    expect(st.body.threshold).toBe(75);
    if (!st.body.eligible) {
      await student.post(`/offerings/${seed.oDs.id}/certificate`).expect(400);
      const content = await student.get(`/offerings/${seed.oDs.id}/content`).expect(200);
      const all = [...content.body.general.materials, ...content.body.units.flatMap((u: { materials: unknown[] }) => u.materials)] as { id: string; locked: boolean; completed: boolean }[];
      for (const m of all.filter((x) => !x.locked && !x.completed)) await student.post(`/materials/${m.id}/complete`).expect(200);
    }
    const c = await student.post(`/offerings/${seed.oDs.id}/certificate`).expect(200);
    expect(c.body.serial).toMatch(/^EO-\d{4}-/);
    const pdf = await student.get(`/certificates/${c.body.id}/pdf`).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    await student2.get(`/certificates/${c.body.id}/pdf`).expect(404);
    const v = await request(app.getHttpServer()).get(`/api/v1/public/certificates/${c.body.serial}`).expect(200);
    expect(v.body).toMatchObject({ valid: true, holder: 'Aarav Sharma' });
    expect(v.body).not.toHaveProperty('email');
    await faculty2.post(`/certificates/${c.body.id}/revoke`, { reason: 'Issued in error' }).expect(200);
    expect((await request(app.getHttpServer()).get(`/api/v1/public/certificates/${c.body.serial}`)).body.valid).toBe(false);
  });
});

describe('Dashboards, reports, admin', () => {
  it('student dashboard uses real data', async () => {
    const d = await student.get('/dashboard/student').expect(200);
    expect(d.body.cards.activeCourses).toBeGreaterThanOrEqual(3);
    expect(d.body.semester.name).toMatch(/Semester V/);
    const p = await student.get('/me/progress').expect(200);
    expect(p.body[0].progress).toHaveProperty('percent');
  });
  it('faculty dashboard lists teaching courses with pending work', async () => {
    const d = await faculty.get('/dashboard/faculty').expect(200);
    expect(d.body.courses.length).toBeGreaterThanOrEqual(2);
  });
  it('admin dashboard and HOD department scope', async () => {
    const a = await admin.get('/dashboard/admin').expect(200);
    expect(a.body.cards.students).toBe(12);
    expect(a.body.departments.length).toBe(3);
    const h = await hod.get('/dashboard/admin').expect(200);
    expect(h.body.departments.length).toBe(1);
    await faculty.get('/dashboard/admin').expect(403);
  });
  it('course performance report with at-risk students', async () => {
    const r = await faculty.get(`/reports/course-performance/${seed.oDaa.id}`).expect(200);
    const practice = r.body.assignments.find((a: { id: string }) => a.id === seed.practice.id);
    expect(practice.submitted).toBe(10);
    expect(practice.missing).toBe(2);
    expect(r.body.distribution).toHaveLength(10);
    const csv = await faculty.get(`/reports/course-performance/${seed.oDaa.id}/csv`).expect(200);
    expect(csv.text).toMatch(/Submission rate/);
    await student.get(`/reports/course-performance/${seed.oDaa.id}`).expect(403);
  });
  it('CSV user import validates in a dry run before creating accounts', async () => {
    const csv = 'email,firstName,lastName,role,registrationNo,rollNo,departmentCode,programCode,yearOfStudy,division\n' +
      'new.one@demo.eduorbit.local,New,One,STUDENT,SIT2024COMP099,99,COMP,BE-COMP,3,A\n' +
      'bad-email,Bad,Row,STUDENT,,,,,,\n';
    const dry = await admin.post('/users/import', { csv, dryRun: true }).expect(200);
    expect(dry.body).toMatchObject({ total: 2, valid: 1, invalid: 1 });
    await admin.post('/users/import', { csv, dryRun: false }).expect(400);
    const ok = await admin.post('/users/import', { csv: csv.split('\n').slice(0, 2).join('\n'), dryRun: false }).expect(200);
    expect(ok.body.valid).toBe(1);
    const list = await admin.get('/users?q=SIT2024COMP099').expect(200);
    expect(list.body.items[0].roles).toEqual(['STUDENT']);
  });
  it('deactivating a user revokes their sessions', async () => {
    const victim = await login(app, 'saanvi.jadhav@demo.eduorbit.local');
    const list = await admin.get('/users?q=saanvi').expect(200);
    await admin.patch(`/users/${list.body.items[0].id}`, { status: 'INACTIVE' }).expect(200);
    await victim.get('/auth/me').expect(401);
  });
});

describe('Background worker', () => {
  it('delivers queued email, sends deadline reminders once, and sweeps quizzes/files', async () => {
    const db = app.get<Db>(DB);
    const deps = { db, files: app.get(FilesService), quizzes: app.get(QuizzesService), notifications: app.get(NotificationsService) };
    const p = pool();
    await createDb(p).execute(sql`update assignments set due_at = now() + interval '6 hours' where id = ${seed.lab1.id}`);
    await p.end();
    const r1 = await runAll(deps);
    expect(r1.emails).toBeGreaterThan(0);
    expect(r1.reminders).toBeGreaterThan(0);
    const r2 = await runAll(deps);
    expect(r2.reminders).toBe(0); // idempotent
    const pending = await db.execute<{ n: number }>(sql`select count(*)::int as n from email_outbox where status = 'PENDING'`);
    expect(pending.rows[0].n).toBe(0);
  });
});
