import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { toPage } from '../../common/dto/page-query.dto.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type {
  ListDeliveriesQueryDto,
  RegisterDeviceTokenDto,
} from './dto/notification.dto.js';
import { NotificationSender } from './notification-sender.service.js';
import { HIDDEN_BODY, isSensitive } from './sensitive.js';

export interface NewNotification {
  userId: string;
  /** e.g. collection_recorded, account_approved */
  type: string;
  title: string;
  /** Amounts in it are already formatted with commas (Money.format). */
  body: string;
  data?: Prisma.InputJsonObject;
  /**
   * Also send it by SMS to the user's phone. For money movements only
   * (collections, payouts): each SMS costs money.
   */
  sms?: boolean;
}

/**
 * Notifications: the in-app inbox, plus push and SMS through the outbox.
 * Inbox queries are always scoped to the owner.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: NotificationSender,
    private readonly audit: AuditLogsService,
  ) {}

  /**
   * Notifies a user: an inbox item, a push notification, and an SMS when
   * `sms` is set. Pass `tx` to save it with the change it reports: push and
   * SMS go out only once that change is committed, and never if it rolls back.
   */
  async notify(
    notification: NewNotification,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const { sms, ...item } = notification;
    const id = randomUUID();
    await tx.notification.create({ data: { id, ...item } });

    const deliveries: Prisma.NotificationDeliveryCreateManyInput[] = [
      {
        notificationId: id,
        userId: item.userId,
        channel: 'PUSH',
        title: item.title,
        body: item.body,
        // Lets the app open the right screen when the push is tapped.
        data: { ...item.data, type: item.type, notificationId: id },
      },
    ];
    if (sms) {
      const user = await tx.user.findUnique({
        where: { id: item.userId },
        select: { phone: true },
      });
      if (user?.phone) {
        deliveries.push({
          notificationId: id,
          userId: item.userId,
          channel: 'SMS',
          destination: user.phone,
          body: item.body,
        });
      }
    }
    await tx.notificationDelivery.createMany({ data: deliveries });
    this.sender.kick();
  }

  /**
   * Sends an SMS that isn't an inbox item, such as a one-time code. Mark
   * it `sensitive` and its text is hidden from the delivery log and wiped
   * once it is sent.
   */
  async sendSms(
    sms: { userId?: string; phone: string; body: string; sensitive?: boolean },
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    await tx.notificationDelivery.create({
      data: {
        userId: sms.userId,
        channel: 'SMS',
        destination: sms.phone,
        body: sms.body,
        data: sms.sensitive ? { sensitive: true } : undefined,
      },
    });
    this.sender.kick();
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

  // ---------- app tokens ----------

  /**
   * Saves the app's FCM token for the signed-in user. A token already saved
   * for someone else moves to this user: the same phone, a different person
   * signed in.
   */
  async registerDevice(userId: string, dto: RegisterDeviceTokenDto) {
    await this.prisma.deviceToken.upsert({
      where: { token: dto.token },
      create: { userId, token: dto.token, platform: dto.platform },
      update: { userId, platform: dto.platform, lastUsedAt: new Date() },
    });
  }

  /** Stops push to this app, e.g. when the user signs out of it. */
  async unregisterDevice(userId: string, token: string) {
    await this.prisma.deviceToken.deleteMany({ where: { userId, token } });
  }

  // ---------- delivery log (Super Admin) ----------

  /** Push and SMS deliveries, newest first, to follow up failed SMS. */
  async deliveries(query: ListDeliveriesQueryDto) {
    const rows = await this.prisma.notificationDelivery.findMany({
      where: {
        status: query.status,
        channel: query.channel,
        userId: query.userId,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        channel: true,
        status: true,
        destination: true,
        title: true,
        body: true,
        attempts: true,
        nextAttemptAt: true,
        lastError: true,
        sentAt: true,
        createdAt: true,
        notificationId: true,
        data: true,
        user: { select: { id: true, fullName: true, role: true } },
      },
    });
    const page = toPage(rows, query.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map(({ data, ...d }) => ({
        ...d,
        // One-time codes never show here.
        body: isSensitive(data) ? HIDDEN_BODY : d.body,
        // Only waiting rows have a next try.
        nextAttemptAt: d.status === 'PENDING' ? d.nextAttemptAt : null,
      })),
    };
  }

  /** Sends a FAILED or SKIPPED delivery again, from the first try. */
  async retry(id: string, actor: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      const delivery = await tx.notificationDelivery.findUnique({
        where: { id },
        select: { status: true, channel: true, lastError: true },
      });
      if (!delivery) throw new NotFoundException('Delivery not found');
      const { count } = await tx.notificationDelivery.updateMany({
        where: { id, status: { in: ['FAILED', 'SKIPPED'] } },
        data: {
          status: 'PENDING',
          attempts: 0,
          nextAttemptAt: new Date(),
          claimToken: null,
        },
      });
      if (count === 0) {
        throw new ConflictException(
          `This delivery is ${delivery.status}; only FAILED or SKIPPED ones can be sent again`,
        );
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'notification_delivery.retry',
          entityType: 'notification_delivery',
          entityId: id,
          before: { status: delivery.status, lastError: delivery.lastError },
          after: { status: 'PENDING' },
        },
        tx,
      );
    });
    this.sender.kick();
    return { id, status: 'PENDING' };
  }
}
