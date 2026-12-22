import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { toPage } from '../../common/dto/page-query.dto.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import type { Role } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { CreateAnnouncementDto } from './dto/notification.dto.js';
import { NotificationSender } from './notification-sender.service.js';

/** Rows written per insert, to keep each statement a sensible size. */
const CHUNK = 500;

const ROLES: Record<CreateAnnouncementDto['audience'], Role[]> = {
  SAVERS: ['SAVER'],
  STAFF: ['ADMIN', 'SUPER_ADMIN'],
  EVERYONE: ['SAVER', 'ADMIN', 'SUPER_ADMIN'],
};

/**
 * Announcements from the Super Admin: an inbox item and a push notification
 * for every active user in the audience. No SMS: they aren't money movements.
 */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: NotificationSender,
    private readonly audit: AuditLogsService,
  ) {}

  async create(dto: CreateAnnouncementDto, actor: AuthUser) {
    const announcement = await this.prisma.$transaction(
      async (tx) => {
        const users = await tx.user.findMany({
          where: {
            role: { in: ROLES[dto.audience] },
            status: 'ACTIVE',
            id: { not: actor.id },
          },
          select: { id: true },
        });
        const created = await tx.announcement.create({
          data: {
            title: dto.title,
            body: dto.body,
            audience: dto.audience,
            recipients: users.length,
            createdById: actor.id,
          },
        });

        for (let i = 0; i < users.length; i += CHUNK) {
          const items = users.slice(i, i + CHUNK).map((u) => ({
            id: randomUUID(),
            userId: u.id,
          }));
          const data = { announcementId: created.id };
          await tx.notification.createMany({
            data: items.map((n) => ({
              id: n.id,
              userId: n.userId,
              type: 'announcement',
              title: dto.title,
              body: dto.body,
              data,
            })),
          });
          await tx.notificationDelivery.createMany({
            data: items.map((n) => ({
              notificationId: n.id,
              userId: n.userId,
              channel: 'PUSH' as const,
              title: dto.title,
              body: dto.body,
              data: { ...data, type: 'announcement', notificationId: n.id },
            })),
          });
        }

        await this.audit.record(
          {
            actorId: actor.id,
            action: 'announcement.create',
            entityType: 'announcement',
            entityId: created.id,
            after: {
              title: dto.title,
              audience: dto.audience,
              recipients: users.length,
            },
          },
          tx,
        );
        return created;
      },
      // Thousands of savers means thousands of rows.
      { timeout: 60_000 },
    );
    this.sender.kick();
    return announcement;
  }

  /** Announcements sent, newest first. */
  async list(cursor: string | undefined, limit: number) {
    const rows = await this.prisma.announcement.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { createdBy: { select: { id: true, fullName: true } } },
    });
    return toPage(rows, limit);
  }
}
