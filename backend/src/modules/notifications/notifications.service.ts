import { Injectable, NotFoundException } from '@nestjs/common';
import { toPage } from '../../common/dto/page-query.dto.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface NewNotification {
  userId: string;
  /** e.g. collection_recorded, account_approved */
  type: string;
  title: string;
  /** Amounts in it are already formatted with commas (Money.format). */
  body: string;
  data?: Prisma.InputJsonValue;
}

/** The in-app notification inbox. Every query is scoped to the owner. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Notifies a user. Pass `tx` to save it with the change it reports, so a
   * failed change never leaves a notification behind.
   *
   * Today this writes the in-app inbox. Push (FCM) and SMS will be sent
   * from here too, queued after the transaction commits.
   */
  async notify(
    notification: NewNotification,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    await tx.notification.create({ data: notification });
  }

  async inbox(userId: string, cursor: string | undefined, limit: number) {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { ...toPage(rows, limit), unread };
  }

  async markRead(userId: string, id: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { readAt: new Date() },
    });
    if (count === 0) throw new NotFoundException('Notification not found');
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
