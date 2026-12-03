import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import JSZip from 'jszip';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { files, submissionAttempts, submissionFiles, submissions, users } from '../db/schema';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { badRequest, forbidden, notFound } from '../common/http';
import { FilesService } from '../files/files.service';
import { toCsv } from '../users/csv';
import { AssignmentsService } from './assignments.service';
import { EvaluationsService } from './evaluations.service';

const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60);
const MAX_ZIP_BYTES = 500 * 1024 * 1024;

@Injectable()
export class AssignmentExportService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly assignments: AssignmentsService,
    private readonly evaluations: EvaluationsService,
  ) {}

  async marksCsv(u: AuthUser, assignmentId: string) {
    const data = await this.evaluations.listForAssignment(u, assignmentId, { order: 'asc' });
    await this.audit.log({ actorId: u.id, action: 'export.assignment_marks', entityType: 'Assignment', entityId: assignmentId });
    const csv = toCsv(
      ['Roll No', 'Registration No', 'Student', 'Status', 'Submitted At (IST)', 'Late', 'Attempts', 'Evaluation', 'Marks', 'Max Marks'],
      data.items.map((i) => [
        i.student.rollNo, i.student.registrationNo, i.student.name, i.status,
        i.submittedAt ? new Date(i.submittedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
        i.isLate ? 'Yes' : 'No', i.attemptCount, i.evaluationStatus ?? '', i.finalMarks ?? '', data.assignment.maxMarks,
      ]),
    );
    return { filename: `${safe(data.assignment.title)}_marks.csv`, csv };
  }

  /** Zip of every student's latest final attempt files, organised by roll number. */
  async bulkZip(u: AuthUser, assignmentId: string) {
    const asg = await this.assignments.load(assignmentId);
    const acc = await this.access.offering(u, asg.offeringId);
    if (!acc.canEvaluateAll) throw acc.canView ? forbidden() : notFound('Assignment');
    const rows = await this.db
      .select({ attemptNo: submissionAttempts.attemptNo, subId: submissions.id, roll: users.rollNo, first: users.firstName, last: users.lastName, file: files })
      .from(submissionFiles)
      .innerJoin(submissionAttempts, eq(submissionAttempts.id, submissionFiles.attemptId))
      .innerJoin(submissions, eq(submissions.id, submissionAttempts.submissionId))
      .innerJoin(users, eq(users.id, submissions.studentId))
      .innerJoin(files, eq(files.id, submissionFiles.fileId))
      .where(and(eq(submissions.assignmentId, assignmentId), eq(submissionAttempts.isFinal, true)));
    const latest = new Map<string, number>();
    for (const r of rows) latest.set(r.subId, Math.max(latest.get(r.subId) ?? 0, r.attemptNo));
    const chosen = rows.filter((r) => latest.get(r.subId) === r.attemptNo);
    if (!chosen.length) throw badRequest('No submitted files yet');
    const total = chosen.reduce((s, r) => s + r.file.sizeBytes, 0);
    if (total > MAX_ZIP_BYTES) throw badRequest('Too many files to bundle at once (over 500 MB). Download individually.');
    const zip = new JSZip();
    for (const r of chosen) {
      const stream = await this.files.storage.stream(r.file.storageKey);
      const chunks: Buffer[] = [];
      for await (const c of stream) chunks.push(Buffer.from(c));
      zip.file(`${safe(r.roll ?? 'NA')}_${safe(`${r.first}_${r.last}`)}/attempt${r.attemptNo}_${safe(r.file.originalName)}`, Buffer.concat(chunks));
    }
    await this.audit.log({ actorId: u.id, action: 'export.submissions_zip', entityType: 'Assignment', entityId: assignmentId, after: { files: chosen.length } });
    return { filename: `${safe(asg.title)}_submissions.zip`, buffer: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }) };
  }

}
