import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Phones and smart POS terminals registered to Admins. */
@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Field work (registrations, collections) must come from a device that is
   * registered to this Admin and not deactivated. Marks the device as seen.
   */
  async assertUsable(
    deviceId: string,
    agentId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const { count } = await db.device.updateMany({
      where: { id: deviceId, agentId, status: 'ACTIVE' },
      data: { lastSeenAt: new Date() },
    });
    if (count === 0) {
      throw new ForbiddenException(
        'This device is not registered to you or has been deactivated',
      );
    }
  }
}
