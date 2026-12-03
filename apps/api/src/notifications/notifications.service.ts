import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { DB } from '../db/db.module';
import type { Db, DbOrTx } from '../db/client';
import { emailOutbox, notifications, users } from '../db/schema';
import { config } from '../config';
import { offsetOf, page } from '../common/http';

export interface NotifyInput {
  userIds: string[];
  type: string;
  title: string;
  body?: string;
  link?: string;
  email?: boolean;
}

/**
 * In-app notifications + queued email. Notification failures are logged and swallowed:
 * they must never roll back or block the academic action that triggered them.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');
  constructor(@Inject(DB) private readonly db: Db) {}

  async notify(n: NotifyInput, tx: DbOrTx = this.db) {
    const ids = [...new Set(n.userIds)].filter(Boolean);
    if (!ids.length) return;
    try {
      for (let i = 0; i < ids.length; i += 500) {
        const chunk = ids.slice(i, i + 500);
        await tx.insert(notifications).values(chunk.map((userId) => ({ userId, type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null })));
        if (n.email) {
          const recipients = await tx.select({ email: users.email }).from(users).where(and(inArray(users.id, chunk), eq(users.status, 'ACTIVE')));
          if (recipients.length)
            await tx.insert(emailOutbox).values(
              recipients.map((r) => ({
                to: r.email,
                subject: `[${config.brandName}] ${n.title}`,
                body: `${n.body ?? n.title}\n\n${n.link ? `${config.appUrl}${n.link}` : config.appUrl}`,
              })),
            );
        }
      }
    } catch (e) {
      this.logger.warn(`Failed to record notification "${n.title}": ${(e as Error).message}`);
    }
  }

  async queueEmail(to: string, subject: string, body: string, tx: DbOrTx = this.db) {
    await tx.insert(emailOutbox).values({ to, subject: `[${config.brandName}] ${subject}`, body });
  }

  async list(userId: string, p: { page: number; pageSize: number; unreadOnly?: boolean }) {
    const where = p.unreadOnly ? and(eq(notifications.userId, userId), isNull(notifications.readAt)) : eq(notifications.userId, userId);
    const [items, [{ total }], [{ unread }]] = await Promise.all([
      this.db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(p.pageSize).offset(offsetOf(p)),
      this.db.select({ total: count() }).from(notifications).where(where),
      this.db.select({ unread: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
    ]);
    return { ...page(items, total, p), unread };
  }

  async markRead(userId: string, ids: string[] | 'all') {
    const base = and(eq(notifications.userId, userId), isNull(notifications.readAt));
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(ids === 'all' ? base : and(base, inArray(notifications.id, ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])));
  }
}
