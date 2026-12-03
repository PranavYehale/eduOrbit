import { Inject, Injectable, Logger, PayloadTooLargeException } from '@nestjs/common';
import { DEFAULT_MATERIAL_EXTENSIONS } from '@eduorbit/shared';
import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DB } from '../db/db.module';
import type { Db } from '../db/client';
import { assignments, enrollments, files, materials, offerings, submissionAttempts, submissionFiles, submissions, users, courses } from '../db/schema';
import { AccessService } from '../common/access.service';
import type { AuthUser } from '../common/auth.types';
import { hmac, safeEqual, sha256 } from '../common/crypto';
import { badRequest, forbidden, notFound } from '../common/http';
import { IMAGE_EXT, safeDisplayName, validateFileContent } from './file-validation';
import { scanBuffer } from './scanner';
import { createStorage, StorageDriver } from './storage';

export type UploadPurpose = 'MATERIAL' | 'SUBMISSION' | 'AVATAR' | 'DISCUSSION' | 'ANNOUNCEMENT';
const URL_TTL_SECONDS = 300;
const INLINE_SAFE = /^(application\/pdf|image\/(png|jpeg|gif|webp)|video\/(mp4|webm)|audio\/mpeg|text\/plain)$/;

@Injectable()
export class FilesService {
  private readonly logger = new Logger('Files');
  readonly storage: StorageDriver = createStorage();

  constructor(@Inject(DB) private readonly db: Db, private readonly access: AccessService) {}

  async upload(user: AuthUser, file: Express.Multer.File | undefined, ctx: { purpose: UploadPurpose; offeringId?: string; assignmentId?: string }) {
    if (!file) throw badRequest('Choose a file to upload');
    const name = safeDisplayName(Buffer.from(file.originalname, 'latin1').toString('utf8'));
    let allowed: string[];
    let maxBytes: number;
    switch (ctx.purpose) {
      case 'AVATAR':
        allowed = IMAGE_EXT;
        maxBytes = 2 * 1024 * 1024;
        break;
      case 'MATERIAL':
      case 'ANNOUNCEMENT':
        if (!ctx.offeringId) throw badRequest('offeringId is required');
        await this.access.assertManage(user, ctx.offeringId);
        allowed = DEFAULT_MATERIAL_EXTENSIONS;
        maxBytes = 100 * 1024 * 1024;
        break;
      case 'DISCUSSION':
        if (!ctx.offeringId) throw badRequest('offeringId is required');
        await this.access.assertView(user, ctx.offeringId);
        allowed = ['pdf', 'png', 'jpg', 'jpeg', 'txt', 'zip', 'docx'];
        maxBytes = 5 * 1024 * 1024;
        break;
      case 'SUBMISSION': {
        if (!ctx.assignmentId) throw badRequest('assignmentId is required');
        const [a] = await this.db.select().from(assignments).where(eq(assignments.id, ctx.assignmentId));
        if (!a || a.status !== 'PUBLISHED') throw notFound('Assignment');
        const acc = await this.access.offering(user, a.offeringId);
        if (!acc.isLearner) throw forbidden('Only enrolled students can upload submissions');
        if (!a.allowFileUpload) throw badRequest('This assignment does not accept file uploads');
        allowed = a.allowedExtensions.length ? a.allowedExtensions : ['pdf'];
        maxBytes = a.maxFileSizeMb * 1024 * 1024;
        break;
      }
      default:
        throw badRequest('Unsupported upload purpose');
    }
    if (file.size > maxBytes) throw new PayloadTooLargeException(`File is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit`);
    const check = await validateFileContent(file.buffer, name, allowed);
    if (!check.ok) throw badRequest(check.reason, { file: check.reason });
    const scan = await scanBuffer(file.buffer).catch((e) => {
      this.logger.warn(`Virus scan failed: ${(e as Error).message}`);
      return 'PENDING' as const;
    });
    if (scan === 'INFECTED') throw badRequest('This file was flagged by the virus scanner and was not saved');

    const now = new Date();
    const key = `${ctx.purpose.toLowerCase()}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${check.ext}`;
    await this.storage.put(key, file.buffer, check.mime);
    const [row] = await this.db
      .insert(files)
      .values({ storageKey: key, originalName: name, mimeType: check.mime, sizeBytes: file.size, sha256: sha256(file.buffer), purpose: ctx.purpose, ownerId: user.id, scanStatus: scan })
      .returning();
    return this.toDto(row);
  }

  toDto(f: typeof files.$inferSelect) {
    return { id: f.id, name: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, sha256: f.sha256, scanStatus: f.scanStatus, createdAt: f.createdAt };
  }

  /** Authorization for reading a stored file. Returns whether attachment (download) is permitted. */
  async authorize(user: AuthUser, fileId: string): Promise<{ file: typeof files.$inferSelect; canDownload: boolean }> {
    const [f] = await this.db.select().from(files).where(eq(files.id, fileId));
    if (!f) throw notFound('File');
    if (f.ownerId === user.id) return { file: f, canDownload: true };

    if (f.purpose === 'AVATAR') {
      const [owner] = await this.db.select({ inst: users.institutionId }).from(users).where(eq(users.id, f.ownerId));
      if (owner?.inst === user.institutionId) return { file: f, canDownload: false };
    }
    const mats = await this.db.select().from(materials).where(and(eq(materials.fileId, f.id), isNull(materials.deletedAt)));
    for (const m of mats) {
      const a = await this.access.offering(user, m.offeringId);
      if (a.canManage || a.isOverseer) return { file: f, canDownload: true };
      if (a.canView && (!m.releaseAt || m.releaseAt <= new Date())) return { file: f, canDownload: m.isDownloadable };
    }
    const subs = await this.db
      .select({ sub: submissions, offeringId: assignments.offeringId })
      .from(submissionFiles)
      .innerJoin(submissionAttempts, eq(submissionAttempts.id, submissionFiles.attemptId))
      .innerJoin(submissions, eq(submissions.id, submissionAttempts.submissionId))
      .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
      .where(eq(submissionFiles.fileId, f.id));
    for (const s of subs) {
      if (s.sub.studentId === user.id || s.sub.evaluatorId === user.id) return { file: f, canDownload: true };
      const a = await this.access.offering(user, s.offeringId);
      if (a.canEvaluateAll || a.isOverseer) return { file: f, canDownload: true };
    }
    const [img] = await this.db
      .select({ offering: offerings, inst: courses.institutionId })
      .from(offerings)
      .innerJoin(courses, eq(courses.id, offerings.courseId))
      .where(eq(offerings.imageFileId, f.id))
      .limit(1);
    if (img && img.inst === user.institutionId) return { file: f, canDownload: false };
    // Do not reveal existence of files the user cannot access.
    throw notFound('File');
  }

  async signedUrl(user: AuthUser, fileId: string, disposition: 'inline' | 'attachment') {
    const { file, canDownload } = await this.authorize(user, fileId);
    if (disposition === 'attachment' && !canDownload) throw forbidden('Downloading this resource is disabled by the instructor. You can preview it instead.');
    const disp = disposition === 'inline' && !INLINE_SAFE.test(file.mimeType) ? 'attachment' : disposition;
    if (disp === 'attachment' && !canDownload) throw forbidden('This file type cannot be previewed and downloading is disabled.');
    const expiresAt = new Date(Date.now() + URL_TTL_SECONDS * 1000);
    const direct = await this.storage.presign(file.storageKey, { expiresIn: URL_TTL_SECONDS, fileName: file.originalName, disposition: disp, contentType: file.mimeType });
    if (direct) return { url: direct, expiresAt, disposition: disp };
    const exp = Math.floor(expiresAt.getTime() / 1000);
    const sig = hmac(`${file.id}.${exp}.${disp}`);
    return { url: `/api/v1/files/${file.id}/content?exp=${exp}&disp=${disp}&sig=${sig}`, expiresAt, disposition: disp };
  }

  async openSigned(fileId: string, exp: number, disp: string, sig: string) {
    if (!Number.isFinite(exp) || exp * 1000 < Date.now()) throw forbidden('This link has expired. Go back and open the file again.');
    if (disp !== 'inline' && disp !== 'attachment') throw forbidden('Invalid link');
    if (!safeEqual(hmac(`${fileId}.${exp}.${disp}`), sig)) throw forbidden('Invalid link');
    const [f] = await this.db.select().from(files).where(eq(files.id, fileId));
    if (!f) throw notFound('File');
    return { file: f, stream: await this.storage.stream(f.storageKey), disposition: disp as 'inline' | 'attachment' };
  }

  async openAvatar(user: AuthUser, fileId: string) {
    const { file } = await this.authorize(user, fileId);
    if (file.purpose !== 'AVATAR') throw badRequest('Not an avatar');
    return { file, stream: await this.storage.stream(file.storageKey) };
  }

  /** Ensures files belong to the user, are of the right purpose and unattached/attachable. */
  async claim(user: AuthUser, fileIds: string[], purpose: UploadPurpose) {
    if (!fileIds.length) return [];
    const rows = await this.db.select().from(files).where(and(inArray(files.id, fileIds), eq(files.ownerId, user.id), eq(files.purpose, purpose)));
    if (rows.length !== new Set(fileIds).size) throw badRequest('One or more files are invalid. Please upload them again.');
    return rows;
  }

  /** Removes uploads never attached to anything after 24 hours. */
  async cleanupAbandoned() {
    const cutoff = new Date(Date.now() - 24 * 3600_000);
    const stale = await this.db.select().from(files).where(and(isNull(files.attachedAt), lt(files.createdAt, cutoff))).limit(500);
    let removed = 0;
    for (const f of stale) {
      const refs = await this.db.select({ id: submissionFiles.id }).from(submissionFiles).where(eq(submissionFiles.fileId, f.id)).limit(1);
      const mrefs = await this.db.select({ id: materials.id }).from(materials).where(eq(materials.fileId, f.id)).limit(1);
      if (refs.length || mrefs.length) {
        await this.db.update(files).set({ attachedAt: new Date() }).where(eq(files.id, f.id));
        continue;
      }
      await this.storage.delete(f.storageKey).catch(() => undefined);
      await this.db.delete(files).where(eq(files.id, f.id));
      removed++;
    }
    return removed;
  }

  async enrolledOfferingIds(userId: string) {
    const rows = await this.db.select({ id: enrollments.offeringId }).from(enrollments).where(eq(enrollments.userId, userId));
    return rows.map((r) => r.id);
  }
}
