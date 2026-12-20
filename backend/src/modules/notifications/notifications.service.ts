import { Injectable, NotFoundException } from '@nestjs/common';
import { toPage } from '../../common/dto/page-query.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** The in-app notification inbox. Every query is scoped to the owner. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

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
