/**
 * Seed script.
 *  - Always: roles, permissions and role→permission mapping (idempotent; required in every environment).
 *  - Demo data (fictional institution, people and courses) ONLY when the database has no institution yet
 *    AND NODE_ENV is not "production" (override with SEED_DEMO=force for staging demos).
 * All names, emails and numbers below are invented. No data from the reference screenshots is used.
 */
import 'dotenv/config';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLE_KEYS, ROLE_LABELS } from '@eduorbit/shared';
import * as argon2 from 'argon2';
import { eq, sql } from 'drizzle-orm';
import { randomUUID, createHash } from 'node:crypto';
import PDFDocument from 'pdfkit';
import { createDb, createPool, Db } from './client';
import * as s from './schema';
import { createStorage } from '../files/storage';

export const DEMO_PASSWORD = 'EduOrbit@2026';

export async function seedRoles(db: Db) {
  for (const key of Object.values(PERMISSIONS)) await db.insert(s.permissions).values({ key, description: key }).onConflictDoNothing();
  const perms = await db.select().from(s.permissions);
  for (const key of ROLE_KEYS) {
    await db.insert(s.roles).values({ key, name: ROLE_LABELS[key] }).onConflictDoNothing();
    const [role] = await db.select().from(s.roles).where(eq(s.roles.key, key));
    for (const p of DEFAULT_ROLE_PERMISSIONS[key]) {
      const perm = perms.find((x) => x.key === p)!;
      await db.insert(s.rolePermissions).values({ roleId: role.id, permissionId: perm.id }).onConflictDoNothing();
    }
  }
}

const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const at = (d: Date, h: number, m = 0) => {
  // h:m in IST (UTC+5:30) on date d
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m) - 330 * 60_000);
  return x;
};

async function makePdf(title: string, lines: string[]): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.fontSize(20).fillColor('#3730A3').text(title).moveDown();
    doc.fontSize(11).fillColor('#111827');
    for (const l of lines) doc.text(l).moveDown(0.5);
    doc.end();
  });
}

export async function seedDemo(db: Db, opts: { log?: boolean } = {}) {
  const log = (m: string) => opts.log !== false && console.log(m);
  const hash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const roleId = async (k: string) => (await db.select().from(s.roles).where(eq(s.roles.key, k)))[0].id;

  const [inst] = await db.insert(s.institutions).values({ name: 'Sahyadri Institute of Technology (Demo)', code: 'SIT-DEMO', timezone: 'Asia/Kolkata' }).returning();
  const [comp] = await db.insert(s.departments).values({ institutionId: inst.id, name: 'Computer Engineering', code: 'COMP' }).returning();
  const [it] = await db.insert(s.departments).values({ institutionId: inst.id, name: 'Information Technology', code: 'IT' }).returning();
  await db.insert(s.departments).values({ institutionId: inst.id, name: 'Electronics & Telecommunication', code: 'ENTC' });
  const [beComp] = await db.insert(s.programs).values({ departmentId: comp.id, name: 'B.E. Computer Engineering', code: 'BE-COMP', durationYears: 4 }).returning();
  await db.insert(s.programs).values({ departmentId: it.id, name: 'B.E. Information Technology', code: 'BE-IT', durationYears: 4 });
  const [year] = await db.insert(s.academicYears).values({ institutionId: inst.id, label: '2026-27', startDate: '2026-06-15', endDate: '2027-05-31', isCurrent: true }).returning();
  const [sem5] = await db.insert(s.semesters).values({ academicYearId: year.id, number: 5, name: 'Semester V (Odd)', startDate: '2026-07-01', endDate: '2026-11-30', isCurrent: true }).returning();
  const [sem6] = await db.insert(s.semesters).values({ academicYearId: year.id, number: 6, name: 'Semester VI (Even)', startDate: '2027-01-02', endDate: '2027-05-15' }).returning();
  const [divA] = await db.insert(s.divisions).values({ programId: beComp.id, name: 'A', yearOfStudy: 3 }).returning();
  await db.insert(s.divisions).values({ programId: beComp.id, name: 'B', yearOfStudy: 3 });
  const [a1] = await db.insert(s.batches).values({ divisionId: divA.id, name: 'A1' }).returning();
  const [a2] = await db.insert(s.batches).values({ divisionId: divA.id, name: 'A2' }).returning();

  const mkUser = async (u: Partial<typeof s.users.$inferInsert> & { email: string; firstName: string; lastName: string }, roles: string[]) => {
    const [row] = await db.insert(s.users).values({ institutionId: inst.id, passwordHash: hash, emailVerifiedAt: new Date(), ...u }).returning();
    for (const r of roles) await db.insert(s.userRoles).values({ userId: row.id, roleId: await roleId(r) });
    return row;
  };
  await mkUser({ email: 'superadmin@eduorbit.local', firstName: 'Platform', lastName: 'Owner', employeeId: 'EO-0001' }, ['SUPER_ADMIN']);
  const admin = await mkUser({ email: 'admin@demo.eduorbit.local', firstName: 'Meera', lastName: 'Kulkarni', employeeId: 'SIT-A-001', departmentId: null }, ['COLLEGE_ADMIN']);
  const hod = await mkUser({ email: 'hod.comp@demo.eduorbit.local', firstName: 'Anand', lastName: 'Deshmukh', employeeId: 'SIT-F-010', departmentId: comp.id }, ['HOD', 'FACULTY']);
  const fac = await mkUser({ email: 'faculty@demo.eduorbit.local', firstName: 'Kavita', lastName: 'Joshi', employeeId: 'SIT-F-021', departmentId: comp.id, phone: '+91 90000 00021' }, ['FACULTY']);
  const fac2 = await mkUser({ email: 'faculty2@demo.eduorbit.local', firstName: 'Rohan', lastName: 'Patil', employeeId: 'SIT-F-034', departmentId: comp.id }, ['FACULTY']);
  const evaluator = await mkUser({ email: 'evaluator@demo.eduorbit.local', firstName: 'Sunita', lastName: 'Rao', employeeId: 'EXT-E-007' }, ['EVALUATOR']);

  const studentNames: [string, string][] = [
    ['Aarav', 'Sharma'], ['Diya', 'Kale'], ['Ishaan', 'Gokhale'], ['Ananya', 'Bhosale'], ['Vihaan', 'Pawar'], ['Saanvi', 'Jadhav'],
    ['Arjun', 'Shinde'], ['Myra', 'Chavan'], ['Kabir', 'Mane'], ['Anika', 'Deshpande'], ['Reyansh', 'More'], ['Kiara', 'Naik'],
  ];
  const students = [];
  for (const [i, [f, l]] of studentNames.entries()) {
    const roll = String(21 + i);
    students.push(
      await mkUser(
        {
          email: i === 0 ? 'student@demo.eduorbit.local' : `${f.toLowerCase()}.${l.toLowerCase()}@demo.eduorbit.local`,
          firstName: f, lastName: l, registrationNo: `SIT2024COMP${roll.padStart(3, '0')}`, rollNo: roll, departmentId: comp.id, programId: beComp.id,
          divisionId: divA.id, batchId: i < 6 ? a1.id : a2.id, currentSemesterNo: 5,
        },
        ['STUDENT'],
      ),
    );
  }
  const me = students[0];
  log(`Users: ${6 + students.length}`);

  // Assessment schemes (demo; configure your program's actual rules in Admin → Assessment schemes)
  const [theory] = await db.insert(s.assessmentSchemes).values({ institutionId: inst.id, name: 'Theory Internal Assessment (Demo)', version: 1, description: 'Illustrative scheme for theory courses. Not an official SPPU rule — configure per your syllabus.', patternLabel: '2019 Pattern', courseType: 'THEORY', totalMarks: 30, passingPercent: 40, roundTo: 0, createdById: admin.id }).returning();
  const [cAsg, cUt, cQz] = await db.insert(s.assessmentComponents).values([
    { schemeId: theory.id, key: 'ASG', name: 'Assignments', category: 'ASSIGNMENT', weight: 10, aggregation: 'AVERAGE', position: 1 },
    { schemeId: theory.id, key: 'UT', name: 'Unit tests (best 2)', category: 'UNIT_TEST', weight: 15, aggregation: 'BEST_N', bestN: 2, position: 2 },
    { schemeId: theory.id, key: 'QZ', name: 'Quizzes', category: 'QUIZ', weight: 5, aggregation: 'AVERAGE', position: 3 },
  ]).returning();
  const [lab] = await db.insert(s.assessmentSchemes).values({ institutionId: inst.id, name: 'Laboratory Term Work (Demo)', version: 1, description: 'Illustrative term-work scheme for lab courses.', patternLabel: '2019 Pattern', courseType: 'LAB', totalMarks: 25, passingPercent: 40, roundTo: 0, createdById: admin.id }).returning();
  const [cLab, cViva] = await db.insert(s.assessmentComponents).values([
    { schemeId: lab.id, key: 'LAB', name: 'Lab assignments', category: 'PRACTICAL', weight: 20, aggregation: 'AVERAGE', position: 1 },
    { schemeId: lab.id, key: 'VIVA', name: 'Viva / oral', category: 'OTHER', weight: 5, aggregation: 'AVERAGE', position: 2 },
  ]).returning();

  // Courses & offerings
  const [cDbms] = await db.insert(s.courses).values({ institutionId: inst.id, departmentId: comp.id, code: '310241', title: 'Database Management Systems', description: 'Relational model, SQL, normalisation, transactions and NoSQL fundamentals.', credits: 3, courseType: 'THEORY', patternVersion: '2019' }).returning();
  const [cToc] = await db.insert(s.courses).values({ institutionId: inst.id, departmentId: comp.id, code: '310242', title: 'Theory of Computation', description: 'Automata, grammars, Turing machines and decidability.', credits: 3, courseType: 'THEORY', patternVersion: '2019' }).returning();
  const [cDaa] = await db.insert(s.courses).values({ institutionId: inst.id, departmentId: comp.id, code: '310256', title: 'Design and Analysis of Algorithms Laboratory', description: 'Hands-on implementation and empirical analysis of algorithms.', credits: 1, courseType: 'LAB', patternVersion: '2019' }).returning();
  const [cDs] = await db.insert(s.courses).values({ institutionId: inst.id, departmentId: comp.id, code: 'AC-DS01', title: 'Data Science Fundamentals', description: 'Audit course: data types, cleaning, exploratory analysis and visualisation with Python.', credits: 2, courseType: 'THEORY' }).returning();

  const mkOffering = async (v: Partial<typeof s.offerings.$inferInsert> & { courseId: string; title: string }, owner: string, more: { userId: string; role: 'OWNER' | 'INSTRUCTOR' | 'EVALUATOR' }[] = []) => {
    const [o] = await db.insert(s.offerings).values({ semesterId: sem5.id, programId: beComp.id, status: 'PUBLISHED', publishedAt: days(-60), createdById: owner, startDate: '2026-07-01', endDate: '2026-11-30', ...v }).returning();
    await db.insert(s.courseStaff).values([{ offeringId: o.id, userId: owner, role: 'OWNER' }, ...more.map((m) => ({ offeringId: o.id, ...m }))]);
    return o;
  };
  const oDaa = await mkOffering(
    { courseId: cDaa.id, title: 'DAA Lab — TE COMP A (Batch A1)', description: 'Practical sessions for Design & Analysis of Algorithms. Submit each lab within a week of the session.', divisionId: divA.id, batchId: a1.id, assessmentSchemeId: lab.id, joinCode: 'DAALAB26', joinCodeExpiresAt: days(30), certificateMinCompletion: 80, learningOutcomes: ['Analyse time complexity empirically', 'Apply greedy and dynamic-programming strategies', 'Implement backtracking solutions'], usefulLinks: [{ title: 'Visualgo — algorithm visualisations', url: 'https://visualgo.net/en' }] },
    fac.id,
    [{ userId: evaluator.id, role: 'EVALUATOR' }],
  );
  const oDbms = await mkOffering(
    { courseId: cDbms.id, title: 'DBMS — TE COMP A', description: 'Theory course with weekly assignments and two unit tests.', divisionId: divA.id, assessmentSchemeId: theory.id, joinCode: 'DBMSA026', joinCodeExpiresAt: days(30), learningOutcomes: ['Design normalised relational schemas', 'Write SQL for complex queries', 'Explain transaction isolation'] },
    fac.id,
    [{ userId: fac2.id, role: 'INSTRUCTOR' }, { userId: hod.id, role: 'EVALUATOR' }],
  );
  const oToc = await mkOffering({ courseId: cToc.id, title: 'Theory of Computation — TE COMP A', description: 'Automata theory.', divisionId: divA.id, assessmentSchemeId: theory.id, status: 'DRAFT', publishedAt: null }, fac2.id);
  const oDs = await mkOffering(
    { courseId: cDs.id, title: 'Data Science Fundamentals (Audit)', description: 'Open audit course for all TE students. Self-paced with weekly checkpoints.', listedInCatalog: true, enrollmentMode: 'OPEN', capacity: 120, certificateMinCompletion: 75 },
    fac2.id,
  );
  await mkOffering({ courseId: cToc.id, title: 'Automata Workshop (Approval required)', listedInCatalog: true, enrollmentMode: 'APPROVAL', description: 'Weekend problem-solving workshop. Seats are limited; the coordinator approves requests.', capacity: 40 }, fac2.id);
  void oToc;
  void sem6;

  for (const st of students) {
    for (const o of [oDaa, oDbms]) await db.insert(s.enrollments).values({ offeringId: o.id, userId: st.id, status: 'ACTIVE', source: 'ADMIN', decidedById: admin.id, decidedAt: days(-55) });
  }
  await db.insert(s.enrollments).values({ offeringId: oDs.id, userId: me.id, status: 'ACTIVE', source: 'OPEN' });

  // Units (structure similar to the reference lab course)
  const daaUnits = [];
  for (const [i, t] of [
    'Practice Assignment: Prerequisites for DAA',
    'Lab 1: Enumeration of combinatorial objects (sets, permutations, combinations)',
    'Lab 2: Empirical average number of max updates in max-finding',
    'Lab 3: Josephus problem — arrays, linked list, recurrence, bit trick',
    'Lab 4: Tiling problem',
    'Lab 5: Huffman coding',
  ].entries())
    daaUnits.push((await db.insert(s.units).values({ offeringId: oDaa.id, title: t, position: i + 1 }).returning())[0]);
  const dbmsUnits = [];
  for (const [i, t] of ['Unit I — Introduction to DBMS', 'Unit II — SQL and PL/SQL', 'Unit III — Relational Database Design', 'Unit IV — Transactions & Concurrency', 'Unit V — NoSQL Databases', 'Unit VI — Advances in Databases'].entries())
    dbmsUnits.push((await db.insert(s.units).values({ offeringId: oDbms.id, title: t, position: i + 1, releaseAt: i >= 4 ? days(20) : null }).returning())[0]);
  const dsUnits = [];
  for (const [i, t] of ['Unit I — Introduction', 'Unit II — Data types & statistical description', 'Unit III — Data cleaning and preparation'].entries())
    dsUnits.push((await db.insert(s.units).values({ offeringId: oDs.id, title: t, position: i + 1 }).returning())[0]);

  // Materials (one real generated PDF stored through the storage driver)
  const storage = createStorage();
  const pdf = await makePdf('Lab 1 — Enumeration of Combinatorial Objects', [
    'Objective: generate all subsets, permutations and k-combinations of an n-element set.',
    '1. Implement subset generation using bitmasks and using recursion.',
    '2. Implement permutation generation using Heap\'s algorithm.',
    '3. Generate k-combinations in lexicographic order.',
    '4. Measure running time for n = 5..12 and plot the results.',
    'Submission: a single PDF report with code, output screenshots and the timing plot.',
  ]);
  const key = `material/demo/${randomUUID()}.pdf`;
  await storage.put(key, pdf, 'application/pdf');
  const [pdfFile] = await db.insert(s.files).values({ storageKey: key, originalName: 'Lab1-Enumeration-Handout.pdf', mimeType: 'application/pdf', sizeBytes: pdf.length, sha256: createHash('sha256').update(pdf).digest('hex'), purpose: 'MATERIAL', ownerId: fac.id, scanStatus: 'SKIPPED', attachedAt: new Date() }).returning();
  const matValues: (typeof s.materials.$inferInsert)[] = [
    { offeringId: oDaa.id, unitId: daaUnits[0].id, title: 'Course plan & lab rules', kind: 'NOTE', body: 'Each lab is due one week after the session.\n\n• Submit one PDF per lab (code + output + analysis).\n• Late submissions lose 10% of the marks.\n• Viva is conducted at the end of the term.', position: 1, createdById: fac.id },
    { offeringId: oDaa.id, unitId: daaUnits[1].id, title: 'Lab 1 handout (PDF)', kind: 'FILE', fileId: pdfFile.id, position: 1, createdById: fac.id },
    { offeringId: oDaa.id, unitId: daaUnits[1].id, title: 'Heap’s algorithm explained', kind: 'LINK', url: 'https://en.wikipedia.org/wiki/Heap%27s_algorithm', position: 2, createdById: fac.id },
    { offeringId: oDaa.id, unitId: daaUnits[2].id, title: 'Expected number of max updates (notes)', kind: 'NOTE', body: 'For a random permutation the expected number of updates is the harmonic number H(n) − 1 ≈ ln n. Verify this empirically for n up to 10⁶.', position: 1, createdById: fac.id },
    { offeringId: oDbms.id, unitId: dbmsUnits[0].id, title: 'Unit I lecture slides', kind: 'LINK', url: 'https://www.db-book.com/slides-dir/index.html', position: 1, createdById: fac.id },
    { offeringId: oDbms.id, unitId: dbmsUnits[2].id, title: 'Normalisation walkthrough (video)', kind: 'VIDEO', url: 'https://www.youtube.com/watch?v=GFQaEYEc8_8', position: 1, createdById: fac.id },
    { offeringId: oDbms.id, unitId: dbmsUnits[2].id, title: 'Functional dependency practice sheet', kind: 'NOTE', body: 'Given R(A,B,C,D,E) with F = {A→B, BC→D, D→E}, find candidate keys and decompose into BCNF.', position: 2, createdById: fac.id },
    { offeringId: oDbms.id, unitId: dbmsUnits[4].id, title: 'MongoDB primer', kind: 'LINK', url: 'https://www.mongodb.com/docs/manual/introduction/', position: 1, releaseAt: days(20), createdById: fac.id },
    { offeringId: oDs.id, unitId: dsUnits[0].id, title: 'What is data science?', kind: 'NOTE', body: 'Data science combines statistics, programming and domain knowledge to extract insight from data.', position: 1, createdById: fac2.id },
    { offeringId: oDs.id, unitId: dsUnits[1].id, title: 'Descriptive statistics refresher', kind: 'LINK', url: 'https://www.khanacademy.org/math/statistics-probability', position: 1, createdById: fac2.id },
  ];
  const mats = await db.insert(s.materials).values(matValues).returning();
  await db.insert(s.materialCompletions).values([{ materialId: mats[0].id, userId: me.id }, { materialId: mats[1].id, userId: me.id }, { materialId: mats[4].id, userId: me.id }, { materialId: mats[8].id, userId: me.id }]);

  // Assignments
  const rubric4 = (aid: string, max: number) =>
    db.insert(s.rubricCriteria).values([
      { assignmentId: aid, title: 'Correctness', description: 'Program produces correct output for all cases', maxMarks: max * 0.4, position: 1 },
      { assignmentId: aid, title: 'Method / approach', description: 'Appropriate algorithm and complexity analysis', maxMarks: max * 0.3, position: 2 },
      { assignmentId: aid, title: 'Conceptual understanding', description: 'Explains why the approach works', maxMarks: max * 0.2, position: 3 },
      { assignmentId: aid, title: 'Documentation', description: 'Report quality, comments, output screenshots', maxMarks: max * 0.1, position: 4 },
    ]).returning();
  const [practice] = await db.insert(s.assignments).values({
    offeringId: oDaa.id, unitId: daaUnits[0].id, title: 'Practice Assignment: Array & matrix problems', kind: 'SUBJECTIVE', status: 'PUBLISHED', maxMarks: 10,
    instructions: '1. Find the second largest element in an array.\n2. Merge two sorted arrays.\n3. Count occurrences of each element.\n4. Check whether two strings are anagrams.\n5. Find the missing number in 1..N.\n6. Move all zeros to the end preserving order.\n7. Transpose a matrix and check whether it is symmetric.\n\nUpload a single PDF/DOCX with code and outputs, or paste your answer.',
    startAt: days(-30), dueAt: at(days(-12), 23, 0), latePolicy: 'ALLOW_WITH_PENALTY', latePenaltyPercent: 10, maxAttempts: 2, allowedExtensions: ['pdf', 'docx', 'zip', 'txt'], maxFileSizeMb: 10, maxFiles: 3,
    defaultEvaluatorId: evaluator.id, assessmentComponentId: cLab.id, publishedAt: days(-30), createdById: fac.id,
  }).returning();
  const practiceRubric = await rubric4(practice.id, 10);
  const [lab1] = await db.insert(s.assignments).values({
    offeringId: oDaa.id, unitId: daaUnits[1].id, title: 'Lab 1: Enumeration of combinatorial objects', kind: 'LAB', status: 'PUBLISHED', maxMarks: 10,
    instructions: 'Follow the Lab 1 handout. Submit one PDF report containing code, sample runs and the timing plot.',
    startAt: days(-3), dueAt: at(days(5), 23, 0), gracePeriodMinutes: 60, latePolicy: 'ALLOW_WITH_PENALTY', latePenaltyPercent: 10, closeAt: at(days(12), 23, 0), allowTextAnswer: false, allowedExtensions: ['pdf'], maxFileSizeMb: 10, maxFiles: 1,
    defaultEvaluatorId: evaluator.id, assessmentComponentId: cLab.id, publishedAt: days(-3), createdById: fac.id,
  }).returning();
  await rubric4(lab1.id, 10);
  await db.insert(s.assignments).values({
    offeringId: oDaa.id, unitId: daaUnits[2].id, title: 'Lab 2: Max-update experiment', kind: 'LAB', status: 'DRAFT', maxMarks: 10, instructions: 'Draft — to be published after Lab 1.', dueAt: at(days(14), 23, 0), allowedExtensions: ['pdf'], createdById: fac.id, assessmentComponentId: cLab.id,
  });
  const [quizAsg] = await db.insert(s.assignments).values({
    offeringId: oDbms.id, unitId: dbmsUnits[2].id, title: 'Normalisation checkpoint (auto-graded)', kind: 'QUESTION_SET', status: 'PUBLISHED', maxMarks: 5,
    instructions: 'Answer all questions. Objective questions are graded automatically; your teacher publishes the result.', dueAt: at(days(3), 18, 0), latePolicy: 'DISALLOW', allowFileUpload: false, allowTextAnswer: false, allowedExtensions: [], assessmentComponentId: cAsg.id, publishedAt: days(-2), createdById: fac.id,
  }).returning();
  await db.insert(s.assignmentQuestions).values([
    { assignmentId: quizAsg.id, position: 1, type: 'MCQ_SINGLE', prompt: 'Which normal form removes partial dependencies?', options: [{ id: 'a', text: '1NF' }, { id: 'b', text: '2NF' }, { id: 'c', text: '3NF' }, { id: 'd', text: 'BCNF' }], correct: 'b', marks: 1 },
    { assignmentId: quizAsg.id, position: 2, type: 'MCQ_MULTI', prompt: 'Select every property guaranteed by a lossless-join, dependency-preserving 3NF decomposition.', options: [{ id: 'a', text: 'Lossless join' }, { id: 'b', text: 'Dependency preservation' }, { id: 'c', text: 'No redundancy at all' }], correct: ['a', 'b'], marks: 1 },
    { assignmentId: quizAsg.id, position: 3, type: 'TRUE_FALSE', prompt: 'Every BCNF relation is also in 3NF.', correct: true, marks: 1 },
    { assignmentId: quizAsg.id, position: 4, type: 'FILL_BLANK', prompt: 'A set of attributes that functionally determines all attributes of a relation is called a ______ key.', correct: ['super', 'superkey', 'super key'], marks: 1 },
    { assignmentId: quizAsg.id, position: 5, type: 'MATCH', prompt: 'Match each anomaly with its cause.', pairs: [{ left: 'Insertion anomaly', right: 'Cannot add data without other data' }, { left: 'Deletion anomaly', right: 'Losing unrelated data on delete' }, { left: 'Update anomaly', right: 'Inconsistent copies after update' }], marks: 1 },
  ]);
  const [er] = await db.insert(s.assignments).values({
    offeringId: oDbms.id, unitId: dbmsUnits[0].id, title: 'ER diagram for a college library', kind: 'SUBJECTIVE', status: 'PUBLISHED', maxMarks: 10, requiresModeration: true,
    instructions: 'Draw an ER diagram for a college library (members, books, copies, loans, fines). State all assumptions. Upload a PDF or image.', dueAt: at(days(9), 23, 0), latePolicy: 'ALLOW', allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg'], maxFiles: 2, assessmentComponentId: cAsg.id, publishedAt: days(-5), createdById: fac.id, defaultEvaluatorId: hod.id,
  }).returning();
  void er;

  // Practice assignment submissions: most students submitted; several evaluated, some published.
  const report = Buffer.from('Practice assignment — sample text submission (demo data).\n');
  for (const [i, st] of students.entries()) {
    if (i === 10 || i === 11) continue; // two missing submissions
    const late = i === 7;
    const submittedAt = late ? at(days(-11), 10) : at(days(-13 - (i % 3)), 20);
    const [sub] = await db.insert(s.submissions).values({ assignmentId: practice.id, studentId: st.id, status: late ? 'SUBMITTED_LATE' : 'SUBMITTED', attemptCount: 1, evaluatorId: evaluator.id, firstSubmittedAt: submittedAt, lastSubmittedAt: submittedAt }).returning();
    const contentHash = createHash('sha256').update(report).update(st.id).digest('hex');
    const [att] = await db.insert(s.submissionAttempts).values({ submissionId: sub.id, attemptNo: 1, textAnswer: `Answers by ${st.firstName}:\n1. Track max and second max in one pass — O(n).\n2. Two-pointer merge — O(n+m).\n...`, isFinal: true, isLate: late, lateMinutes: late ? 11 * 60 : 0, submittedAt, receiptCode: `EO-DEMO${String(i).padStart(4, '0')}`, contentHash, needsManual: true }).returning();
    if (i <= 5) {
      const scores = [4, 2.5, 2, 1].map((m, k) => Math.max(0, m - ((i + k) % 3) * 0.5));
      const awarded = scores.reduce((a, b) => a + b, 0);
      const penalty = late ? Math.round(awarded * 10) / 100 : 0;
      const published = i <= 3;
      const [ev] = await db.insert(s.evaluations).values({ submissionId: sub.id, attemptId: att.id, evaluatorId: evaluator.id, status: published ? 'PUBLISHED' : 'SUBMITTED', awardedMarks: awarded, latePenalty: penalty, finalMarks: awarded - penalty, feedback: i === 0 ? 'Good, efficient solutions. Add complexity analysis for Q3 and comment your code.' : 'Correct approach overall. Improve documentation.', submittedAt: days(-6), publishedAt: published ? days(-4) : null, publishedById: published ? fac.id : null }).returning();
      await db.insert(s.evaluationCriteria).values(practiceRubric.map((r, k) => ({ evaluationId: ev.id, criterionId: r.id, awarded: scores[k], comment: k === 0 && i === 0 ? 'All test cases pass.' : null })));
      await db.insert(s.gradeHistory).values({ evaluationId: ev.id, changedById: evaluator.id, action: 'submitted', toMarks: awarded - penalty, toStatus: 'SUBMITTED' });
      if (published) await db.insert(s.gradeHistory).values({ evaluationId: ev.id, changedById: fac.id, action: 'published', fromMarks: awarded - penalty, toMarks: awarded - penalty, fromStatus: 'SUBMITTED', toStatus: 'PUBLISHED' });
      await db.update(s.submissions).set({ status: published ? 'PUBLISHED' : 'EVALUATED' }).where(eq(s.submissions.id, sub.id));
    }
  }
  // Manual marks: Unit Test 1 for DBMS (published) and viva placeholders (draft)
  for (const [i, st] of students.entries()) {
    await db.insert(s.markEntries).values({ offeringId: oDbms.id, componentId: cUt.id, studentId: st.id, itemTitle: 'Unit Test 1', obtained: 18 + (i % 7) * 1.5, maximum: 30, status: 'PUBLISHED', enteredById: fac.id });
  }
  void cQz;
  void cViva;

  // Communication & activities
  await db.insert(s.announcements).values([
    { institutionId: inst.id, authorId: admin.id, title: 'Semester V internal assessment schedule', body: 'Unit Test 2 will be held in the week of 9 November. Detailed timetable will be shared by your department.', audience: 'ALL', isPinned: true, status: 'PUBLISHED', publishedAt: days(-3) },
    { institutionId: inst.id, offeringId: oDaa.id, authorId: fac.id, title: 'Lab 1 handout uploaded', body: 'The Lab 1 handout is now available under Course Content. Bring your laptops to the next session.', audience: 'COURSE', status: 'PUBLISHED', publishedAt: days(-3) },
    { institutionId: inst.id, offeringId: oDbms.id, authorId: fac.id, title: 'Extra doubt-solving session', body: 'Extra session on normalisation this Friday at 4 PM in Lab 3.', audience: 'COURSE', status: 'PUBLISHED', publishedAt: days(-1) },
  ]);
  await db.insert(s.calendarEvents).values([
    { institutionId: inst.id, title: 'Diwali vacation', type: 'HOLIDAY', startAt: at(days(15), 0), endAt: at(days(20), 23, 59), allDay: true, createdById: admin.id },
    { institutionId: inst.id, offeringId: oDbms.id, title: 'DBMS Unit Test 2', type: 'EXAM', startAt: at(days(24), 10), endAt: at(days(24), 11), createdById: fac.id },
  ]);
  const [sess] = await db.insert(s.liveSessions).values([
    { offeringId: oDaa.id, title: 'Lab 1 walkthrough', type: 'LAB', status: 'COMPLETED', startAt: at(days(-3), 14), endAt: at(days(-3), 16), hostId: fac.id, recordingUrl: 'https://example.org/recordings/daa-lab1' },
    { offeringId: oDaa.id, title: 'Lab 2 briefing', type: 'LAB', status: 'SCHEDULED', startAt: at(days(4), 14), endAt: at(days(4), 16), hostId: fac.id },
    { offeringId: oDbms.id, title: 'Webinar: Indexing in practice', type: 'WEBINAR', status: 'SCHEDULED', startAt: at(days(2), 17), endAt: at(days(2), 18), hostId: fac2.id, meetingUrl: 'https://meet.example.org/dbms-indexing' },
  ]).returning();
  await db.insert(s.sessionAttendance).values(students.slice(0, 9).map((st) => ({ sessionId: sess.id, userId: st.id, attended: true })));
  const [thread] = await db.insert(s.discussionThreads).values({ offeringId: oDaa.id, authorId: students[2].id, title: 'Is Heap’s algorithm faster than the recursive swap method?', body: 'Both generate n! permutations. Which one should we use for the timing experiment?', lastActivityAt: days(-1) }).returning();
  const [ans] = await db.insert(s.discussionPosts).values({ threadId: thread.id, authorId: fac.id, body: 'Both are O(n·n!) overall, but Heap’s algorithm does a single swap per permutation. Use it and mention the comparison in your report.' }).returning();
  await db.update(s.discussionThreads).set({ acceptedPostId: ans.id }).where(eq(s.discussionThreads.id, thread.id));
  await db.insert(s.courseReviews).values({ offeringId: oDaa.id, userId: students[3].id, rating: 5, title: 'Well-structured labs', body: 'Handouts are clear and the walkthroughs help a lot.' });
  await db.insert(s.notifications).values([
    { userId: me.id, type: 'marks.published', title: `Marks published: ${practice.title}`, body: oDaa.title, link: `/student/assignments/${practice.id}` },
    { userId: me.id, type: 'assignment.published', title: `New assignment: ${lab1.title}`, body: 'Due in 5 days', link: `/student/assignments/${lab1.id}` },
  ]);
  log(`Demo institution "${inst.name}" seeded. Demo password for all accounts: ${DEMO_PASSWORD}`);
  return { inst, students, fac, fac2, hod, evaluator, admin, oDaa, oDbms, oDs, practice, lab1, quizAsg, er };
}

async function main() {
  const pool = createPool();
  const db = createDb(pool);
  await seedRoles(db);
  console.log('Roles & permissions ensured.');
  const [{ n }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from institutions`)).rows;
  const allowDemo = process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO === 'force';
  if (n === 0 && allowDemo && process.env.SEED_DEMO !== 'false') await seedDemo(db);
  else if (n === 0) console.log('No institution exists. Create one with SEED_DEMO=force or via the super-admin bootstrap (see docs/deployment.md).');
  else console.log('Institution data already present — demo data not inserted.');
  await pool.end();
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
