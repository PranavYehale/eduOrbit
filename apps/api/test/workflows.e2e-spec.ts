import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bootApp, Client, emails, login, PDF, resetDatabase, Seed } from './helpers';

jest.setTimeout(60_000);

let app: INestApplication;
let seed: Seed;
let student: Client, student2: Client, faculty: Client, evaluator: Client, hod: Client, admin: Client;

beforeAll(async () => {
  seed = await resetDatabase();
  app = await bootApp();
  [student, student2, faculty, evaluator, hod, admin] = await Promise.all([
    login(app, emails.student),
    login(app, emails.student2),
    login(app, emails.faculty),
    login(app, emails.evaluator),
    login(app, emails.hod),
    login(app, emails.admin),
  ]);
});
afterAll(async () => app?.close());

describe('Workflow A — student submission', () => {
  let fileId: string;
  let submissionId: string;

  it('student sees the enrolled course and the assignment (without answer keys)', async () => {
    const courses = await student.get('/offerings?scope=learning').expect(200);
    expect(courses.body.items.map((c: { id: string }) => c.id)).toContain(seed.oDaa.id);
    const a = await student.get(`/assignments/${seed.lab1.id}`).expect(200);
    expect(a.body.title).toMatch(/Lab 1/);
    const quiz = await student.get(`/assignments/${seed.quizAsg.id}`).expect(200);
    expect(quiz.body.questions[0]).not.toHaveProperty('correct');
  });

  it('rejects a file whose content does not match its extension', async () => {
    const r = await student.upload('/files', { purpose: 'SUBMISSION', assignmentId: seed.lab1.id }, { name: 'fake.pdf', content: Buffer.from('MZ not really a pdf') });
    expect(r.status).toBe(400);
  });

  it('rejects a disallowed extension for the assignment', async () => {
    const r = await student.upload('/files', { purpose: 'SUBMISSION', assignmentId: seed.lab1.id }, { name: 'notes.txt', content: Buffer.from('hello') });
    expect(r.status).toBe(400);
  });

  it('uploads a PDF, saves a draft and submits with a receipt', async () => {
    const up = await student.upload('/files', { purpose: 'SUBMISSION', assignmentId: seed.lab1.id }, { name: 'Lab1 Report.pdf', content: PDF }).expect(201);
    fileId = up.body.id;
    expect(up.body.scanStatus).toBe('SKIPPED');
    await student.put(`/assignments/${seed.lab1.id}/my-submission/draft`, { fileIds: [fileId] }).expect(200);
    const mine = await student.get(`/assignments/${seed.lab1.id}/my-submission`).expect(200);
    expect(mine.body.draft.files).toHaveLength(1);
    expect(mine.body.status).toBe('DRAFT');
    const sub = await student.post(`/assignments/${seed.lab1.id}/my-submission/submit`, { fileIds: [fileId] }).expect(200);
    submissionId = sub.body.submissionId;
    expect(sub.body.status).toBe('SUBMITTED');
    expect(sub.body.receipt.receiptCode).toMatch(/^EO-/);
    expect(sub.body.receipt.contentHash).toHaveLength(64);
    expect(sub.body.receipt.isLate).toBe(false);
  });

  it('prevents a duplicate final submission (max attempts = 1)', async () => {
    const r = await student.post(`/assignments/${seed.lab1.id}/my-submission/submit`, { fileIds: [fileId] });
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/already submitted/i);
  });

  it('faculty sees the submission in the evaluation dashboard', async () => {
    const r = await faculty.get(`/assignments/${seed.lab1.id}/submissions`).expect(200);
    const row = r.body.items.find((i: { submissionId: string }) => i.submissionId === submissionId);
    expect(row.status).toBe('SUBMITTED');
    expect(r.body.summary.submitted).toBe(1);
    expect(r.body.summary.missing).toBe(r.body.summary.students - 1);
  });

  it('faculty can open the submitted file via a signed, expiring URL', async () => {
    const u = await faculty.get(`/files/${fileId}/url?disposition=attachment`).expect(200);
    expect(u.body.url).toMatch(/sig=/);
    const content = await request(app.getHttpServer()).get(u.body.url).expect(200);
    expect(Buffer.from(content.body).subarray(0, 4).toString()).toBe('%PDF');
    const tampered = u.body.url.replace(/sig=[^&]+/, 'sig=bad');
    await request(app.getHttpServer()).get(tampered).expect(403);
  });

  it('another student cannot access the file or the submission', async () => {
    await student2.get(`/files/${fileId}/url`).expect(404);
    await student2.get(`/submissions/${submissionId}`).expect(404);
  });

  describe('Workflow B — evaluation and publication', () => {
    it('student cannot see marks before publication', async () => {
      const mine = await student.get(`/assignments/${seed.lab1.id}/my-submission`).expect(200);
      expect(mine.body.result).toBeNull();
    });

    it('evaluator validates marks against rubric maxima', async () => {
      const d = await evaluator.get(`/submissions/${submissionId}`).expect(200);
      const rubric = d.body.assignment.rubric as { id: string; maxMarks: number }[];
      const bad = await evaluator.put(`/submissions/${submissionId}/evaluation`, { criteria: rubric.map((c) => ({ criterionId: c.id, awarded: c.maxMarks + 1 })), feedback: 'x' });
      expect(bad.status).toBe(400);
      expect(Object.keys(bad.body.fieldErrors).length).toBeGreaterThan(0);
    });

    it('evaluator saves a draft, then submits it', async () => {
      const d = await evaluator.get(`/submissions/${submissionId}`).expect(200);
      const rubric = d.body.assignment.rubric as { id: string; maxMarks: number }[];
      const draft = await evaluator
        .put(`/submissions/${submissionId}/evaluation`, { criteria: rubric.map((c, i) => ({ criterionId: c.id, awarded: i === 0 ? 3.5 : c.maxMarks, comment: i === 0 ? 'Handle n=0' : null })), feedback: 'Well documented. Handle edge cases.' })
        .expect(200);
      expect(draft.body.status).toBe('DRAFT');
      expect(draft.body.finalMarks).toBe(9.5);
      const sub = await evaluator.post(`/submissions/${submissionId}/evaluation/submit`).expect(200);
      expect(sub.body.status).toBe('SUBMITTED');
      // Editing a submitted evaluation is refused until reopened.
      await evaluator.put(`/submissions/${submissionId}/evaluation`, { awardedMarks: 1, criteria: [] }).expect(409);
    });

    it('evaluators cannot publish; faculty publishes marks', async () => {
      await evaluator.post(`/assignments/${seed.lab1.id}/publish-marks`).expect(403);
      const r = await faculty.post(`/assignments/${seed.lab1.id}/publish-marks`).expect(200);
      expect(r.body.published).toBe(1);
    });

    it('student sees only their own published marks and feedback', async () => {
      const mine = await student.get(`/assignments/${seed.lab1.id}/my-submission`).expect(200);
      expect(mine.body.status).toBe('PUBLISHED');
      expect(mine.body.result.finalMarks).toBe(9.5);
      expect(mine.body.result.criteria).toHaveLength(4);
      expect(mine.body.result.feedback).toMatch(/edge cases/);
      const results = await student.get('/me/results').expect(200);
      expect(results.body.some((r: { assignmentId: string }) => r.assignmentId === seed.lab1.id)).toBe(true);
      const other = await student2.get(`/assignments/${seed.lab1.id}/my-submission`).expect(200);
      expect(other.body.result).toBeNull();
    });

    it('gradebook reflects the published result', async () => {
      const gb = await faculty.get(`/offerings/${seed.oDaa.id}/gradebook`).expect(200);
      const row = gb.body.rows.find((r: { student: { id: string } }) => r.student.id === seed.students[0].id);
      expect(row.cells[seed.lab1.id].published).toBe(9.5);
      // Lab scheme: LAB (20, average over practice + lab1) + VIVA 5.
      expect(row.internal.components[0].itemCount).toBe(2);
    });

    it('grade history and audit log record the actions', async () => {
      const d = await faculty.get(`/submissions/${submissionId}`).expect(200);
      expect(d.body.history.map((h: { action: string }) => h.action)).toEqual(expect.arrayContaining(['draft_created', 'submitted', 'published']));
      const logs = await admin.get(`/audit-logs?q=marks.published`).expect(200);
      expect(logs.body.items.some((l: { entityId: string }) => l.entityId === seed.lab1.id)).toBe(true);
      const subLogs = await admin.get(`/audit-logs?q=submission.submitted`).expect(200);
      expect(subLogs.body.total).toBeGreaterThan(0);
    });

    it('reopening published marks requires the owner, a reason, and notifies the student', async () => {
      await evaluator.post(`/submissions/${submissionId}/evaluation/reopen`, { reason: 'Recheck criterion 1' }).expect(403);
      await faculty.post(`/submissions/${submissionId}/evaluation/reopen`, { reason: 'no' }).expect(400);
      const r = await faculty.post(`/submissions/${submissionId}/evaluation/reopen`, { reason: 'Recheck criterion 1' }).expect(200);
      expect(r.body.status).toBe('DRAFT');
      const mine = await student.get(`/assignments/${seed.lab1.id}/my-submission`).expect(200);
      // Previously published evaluation is reopened → no longer visible as a published result.
      expect(mine.body.result).toBeNull();
      const n = await student.get('/notifications').expect(200);
      expect(n.body.items.some((x: { type: string }) => x.type === 'marks.reopened')).toBe(true);
    });
  });
});

describe('Moderation workflow', () => {
  it('evaluation of a moderated assignment must be approved before publication', async () => {
    const up = await student2.upload('/files', { purpose: 'SUBMISSION', assignmentId: seed.er.id }, { name: 'er.pdf', content: PDF }).expect(201);
    const s = await student2.post(`/assignments/${seed.er.id}/my-submission/submit`, { fileIds: [up.body.id], textAnswer: 'Assumption: one copy per loan.' }).expect(200);
    const sid = s.body.submissionId;
    await hod.put(`/submissions/${sid}/evaluation`, { awardedMarks: 8, feedback: 'Good ERD' }).expect(200);
    await hod.post(`/submissions/${sid}/evaluation/submit`).expect(200);
    await faculty.post(`/assignments/${seed.er.id}/publish-marks`).expect(400); // nothing approved yet
    await hod.post(`/submissions/${sid}/evaluation/moderate`, { decision: 'APPROVE' }).expect(403); // cannot moderate own work
    await faculty.post(`/submissions/${sid}/evaluation/moderate`, { decision: 'REJECT' }).expect(400); // note required
    await faculty.post(`/submissions/${sid}/evaluation/moderate`, { decision: 'APPROVE', note: 'OK' }).expect(200);
    const p = await faculty.post(`/assignments/${seed.er.id}/publish-marks`).expect(200);
    expect(p.body.published).toBe(1);
  });
});

describe('Workflow C — configurable internal assessment', () => {
  it('admin creates a scheme; invalid weights are rejected', async () => {
    await admin.post('/assessment-schemes', { name: 'Bad scheme', totalMarks: 20, components: [{ key: 'A', name: 'A', category: 'ASSIGNMENT', weight: 5 }] }).expect(400);
    const s = await admin
      .post('/assessment-schemes', { name: 'Theory IA 2026', totalMarks: 20, passingPercent: 40, components: [{ key: 'ASG', name: 'Assignments', category: 'ASSIGNMENT', weight: 10 }, { key: 'UT', name: 'Unit tests', category: 'UNIT_TEST', weight: 10, aggregation: 'BEST_N', bestN: 1 }] })
      .expect(201);
    expect(s.body.version).toBe(1);
    const v2 = await admin.post('/assessment-schemes', { name: 'Theory IA 2026', totalMarks: 20, components: [{ key: 'ASG', name: 'Assignments', category: 'ASSIGNMENT', weight: 20 }] }).expect(201);
    expect(v2.body.version).toBe(2);
    await faculty.post('/assessment-schemes', { name: 'Faculty scheme', totalMarks: 10, components: [{ key: 'A', name: 'A', category: 'OTHER', weight: 10 }] }).expect(403);
  });

  it('faculty enters and publishes manual unit-test marks; maximum is validated', async () => {
    const im = await faculty.get(`/offerings/${seed.oDbms.id}/internal-marks`).expect(200);
    const ut = im.body.scheme.components.find((c: { key: string }) => c.key === 'UT');
    const entries = im.body.rows.map((r: { student: { id: string } }, i: number) => ({ studentId: r.student.id, obtained: 20 + (i % 5) }));
    await faculty.post(`/offerings/${seed.oDbms.id}/mark-entries`, { componentId: ut.id, title: 'Unit Test 2', maximum: 30, entries: [{ studentId: entries[0].studentId, obtained: 31 }] }).expect(400);
    await faculty.post(`/offerings/${seed.oDbms.id}/mark-entries`, { componentId: ut.id, title: 'Unit Test 2', maximum: 30, entries }).expect(200);
    await faculty.post(`/offerings/${seed.oDbms.id}/mark-entries/publish`, { componentId: ut.id, title: 'Unit Test 2' }).expect(200);
  });

  it('calculates weighted internal marks transparently', async () => {
    const im = await faculty.get(`/offerings/${seed.oDbms.id}/internal-marks`).expect(200);
    const row = im.body.rows.find((r: { student: { id: string } }) => r.student.id === seed.students[0].id);
    const ut = row.computed.components.find((c: { key: string }) => c.key === 'UT');
    // Student 0: UT1 18/30, UT2 20/30 → best 2 of 2 = avg(0.6, 0.6667) × 15
    expect(ut.contribution).toBeCloseTo(((18 / 30 + 20 / 30) / 2) * 15, 4);
    expect(ut.explanation).toMatch(/best 2/);
    const total = row.computed.components.reduce((s: number, c: { contribution: number }) => s + c.contribution, 0);
    expect(row.computed.total).toBe(Math.round(total));
  });

  it('owner finalises, HOD approves, exports match, locking blocks changes', async () => {
    await evaluator.post(`/offerings/${seed.oDbms.id}/internal-marks/finalize`).expect(404);
    const f = await faculty.post(`/offerings/${seed.oDbms.id}/internal-marks/finalize`).expect(200);
    expect(f.body.finalized).toBe(12);
    await faculty.post(`/offerings/${seed.oDbms.id}/internal-marks/approve`).expect(403);
    await hod.post(`/offerings/${seed.oDbms.id}/internal-marks/approve`).expect(200);
    const csv = await faculty.get(`/offerings/${seed.oDbms.id}/internal-marks/export?format=csv`).expect(200);
    const im = await faculty.get(`/offerings/${seed.oDbms.id}/internal-marks`).expect(200);
    const first = im.body.rows[0];
    const line = (csv.text as string).split('\r\n').find((l) => l.includes(first.student.registrationNo))!;
    expect(line.split(',')[3 + im.body.scheme.components.length]).toBe(String(first.snapshot.total));
    const xlsx = await faculty.get(`/offerings/${seed.oDbms.id}/internal-marks/export?format=xlsx`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(xlsx.status).toBe(200);
    expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    const struct = await admin.get('/academic/structure').expect(200);
    const sem = struct.body.semesters.find((s: { isCurrent: boolean }) => s.isCurrent);
    await faculty.post(`/academic/semesters/${sem.id}/marks-lock`, { locked: true }).expect(403);
    await admin.post(`/academic/semesters/${sem.id}/marks-lock`, { locked: true, reason: 'End of term' }).expect(200);
    const ut = im.body.scheme.components.find((c: { key: string }) => c.key === 'UT');
    await faculty.post(`/offerings/${seed.oDbms.id}/mark-entries`, { componentId: ut.id, title: 'Unit Test 2', maximum: 30, entries: [{ studentId: first.student.id, obtained: 25 }] }).expect(409);
    await admin.post(`/academic/semesters/${sem.id}/marks-lock`, { locked: false, reason: 'Correction window' }).expect(200);
  });

  it('student sees their own finalised internal marks only', async () => {
    const r = await student.get(`/offerings/${seed.oDbms.id}/internal-marks`).expect(200);
    expect(r.body.mine.finalized).toBe(true);
    expect(r.body).not.toHaveProperty('rows');
  });
});

describe('Workflow D — access control', () => {
  it('unauthenticated requests are rejected', async () => {
    await request(app.getHttpServer()).get('/api/v1/offerings').expect(401);
  });
  it('state-changing requests without the CSRF token are rejected', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/login').send({ identifier: emails.student, password: 'EduOrbit@2026' }).expect(200);
    await agent.post('/api/v1/enrollments/join').send({ code: 'DAALAB26' }).expect(403);
  });
  it('students cannot modify marks or publish results', async () => {
    const r = await faculty.get(`/assignments/${seed.practice.id}/submissions`).expect(200);
    const someone = r.body.items.find((i: { submissionId: string | null }) => i.submissionId);
    await student.put(`/submissions/${someone.submissionId}/evaluation`, { awardedMarks: 10 }).expect(404);
    await student.post(`/assignments/${seed.practice.id}/publish-marks`).expect(403);
    await student.post(`/submissions/${someone.submissionId}/evaluation/submit`).expect(404);
  });
  it('an evaluator cannot access an unassigned course', async () => {
    await evaluator.get(`/offerings/${seed.oDbms.id}`).expect(404);
    await evaluator.get(`/assignments/${seed.quizAsg.id}/submissions`).expect(404);
    await evaluator.get(`/offerings/${seed.oDbms.id}/students`).expect(404);
  });
  it('an evaluator only sees submissions assigned to them', async () => {
    const r = await evaluator.get(`/assignments/${seed.practice.id}/submissions`).expect(200);
    expect(r.body.onlyAssigned).toBe(true);
    expect(r.body.items.every((i: { evaluator: string | null }) => i.evaluator === 'Sunita Rao')).toBe(true);
  });
  it('students cannot see staff-only data', async () => {
    await student.get(`/offerings/${seed.oDaa.id}/gradebook`).expect(403);
    await student.get(`/offerings/${seed.oDaa.id}/students`).expect(403);
    await student.get('/users').expect(403);
    await student.get('/audit-logs').expect(403);
    const detail = await student.get(`/offerings/${seed.oDaa.id}`).expect(200);
    expect(detail.body.joinCode).toBeUndefined();
  });
  it('faculty cannot grant super-admin or manage users', async () => {
    await faculty.post('/users', { email: 'x@y.z', firstName: 'X', lastName: 'Y', roles: ['SUPER_ADMIN'] }).expect(403);
    await admin.post('/users', { email: 'x@y.zz', firstName: 'X', lastName: 'Y', roles: ['SUPER_ADMIN'] }).expect(403);
  });
});
