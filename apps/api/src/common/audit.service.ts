import { Inject, Injectable, Logger } from '@nestjs/common';
import { DB } from '../db/db.module';
import type { DbOrTx, Db } from '../db/client';
import { auditLogs } from '../db/schema';

const REDACT = new Set(['passwordHash', 'password', 'tokenHash', 'csrfToken', 'token', 'correct']);

function redact(v: unknown): unknown {
  if (v == null || typeof v !== 'object') return v;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(redact);
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, val]) => [k, REDACT.has(k) ? '[redacted]' : redact(val)]));
}

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}

/** Append-only audit trail. Pass the transaction handle so the audit row commits atomically with the change. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');
  constructor(@Inject(DB) private readonly db: Db) {}

  async log(e: AuditEntry, tx: DbOrTx = this.db) {
    await tx.insert(auditLogs).values({
      actorId: e.actorId,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId ?? null,
      before: (redact(e.before) ?? null) as object | null,
      after: (redact(e.after) ?? null) as object | null,
      ip: e.ip ?? null,
    });
  }
}
