import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { FileStorage } from '../../common/storage/file-storage.js';
import { detectImageType, mimeOfKey } from '../../common/storage/image-type.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

/** The saver's photo, or a picture of their national ID. */
export type PhotoKind = 'photo' | 'id-photo';

/** Largest image accepted. The app shrinks camera photos before sending. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** How long after signing up a saver can add photos from the app. */
export const SIGN_UP_UPLOAD_HOURS = 24;

const FIELD = {
  photo: 'photoKey',
  'id-photo': 'nationalIdPhotoKey',
} as const;

const ACTION = {
  photo: 'saver.photo',
  'id-photo': 'saver.id_photo',
} as const;

/** What arrives from the multipart upload. */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

/**
 * Where the API serves a stored image, or null when there is none. The
 * `v` part changes with each upload, so apps and browsers can cache it.
 */
export function photoUrl(
  saverId: string,
  kind: PhotoKind,
  key: string | null | undefined,
) {
  if (!key) return null;
  const version = key.slice(key.lastIndexOf('-') + 1, key.lastIndexOf('.'));
  return `/api/v1/savers/${saverId}/${kind}?v=${version}`;
}

interface Uploader {
  /** Staff on the web or in the field. */
  actor?: AuthUser;
  /** The saver themselves, from the app, right after signing up. */
  signUp?: boolean;
  ipAddress?: string;
}

/**
 * Saver photos and national ID images. Files go to FileStorage under keys
 * the server makes; the database keeps the key. Only JPEG, PNG and WebP up
 * to 5 MB are taken, checked by the file's own bytes. They are served only
 * to staff and to the saver themselves, never from a public URL.
 */
@Injectable()
export class SaverPhotosService {
  private readonly logger = new Logger(SaverPhotosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly audit: AuditLogsService,
  ) {}

  /** Saves a new image, replacing the old one. */
  async upload(
    saverId: string,
    kind: PhotoKind,
    file: UploadedImage | undefined,
    by: Uploader,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException(
        'Send the image as a form field named "file"',
      );
    }
    const type = detectImageType(file.buffer);
    if (!type) {
      throw new BadRequestException('Send a JPEG, PNG or WebP image');
    }

    const profile = await this.loadProfile(saverId);
    if (by.signUp) {
      const fresh =
        profile.user.status === 'PENDING' &&
        profile.registeredById === null &&
        profile.user.createdAt.getTime() >
          Date.now() - SIGN_UP_UPLOAD_HOURS * 3_600_000;
      if (!fresh) {
        throw new ForbiddenException(
          `Photos can be added here only within ${SIGN_UP_UPLOAD_HOURS} hours of signing up. Ask an administrator.`,
        );
      }
    } else if (profile.user.status === 'DEACTIVATED') {
      throw new ConflictException('This saver is deactivated');
    }

    const field = FIELD[kind];
    const old = profile[field];
    const key = `savers/${saverId}/${kind}-${randomUUID()}.${type.ext}`;
    await this.storage.put(key, file.buffer);

    try {
      await this.prisma.$transaction(async (tx) => {
        // Only if nobody changed it meanwhile, so no file is left orphaned.
        const { count } = await tx.saverProfile.updateMany({
          where: { id: profile.id, [field]: old },
          data: { [field]: key },
        });
        if (count === 0) {
          throw new ConflictException(
            'The image was changed at the same moment. Try again.',
          );
        }
        await this.audit.record(
          {
            actorId: by.actor?.id ?? saverId,
            action: `${ACTION[kind]}_set`,
            entityType: 'user',
            entityId: saverId,
            before: { replaced: old !== null },
            after: { contentType: type.mime, bytes: file.buffer.length },
            ipAddress: by.ipAddress,
            deviceId: by.actor?.deviceId,
          },
          tx,
        );
      });
    } catch (e) {
      await this.removeQuietly(key);
      throw e;
    }
    if (old) await this.removeQuietly(old);

    return {
      url: photoUrl(saverId, kind, key),
      contentType: type.mime,
      bytes: file.buffer.length,
    };
  }

  /** The stored image, for staff or the saver themselves. */
  async read(saverId: string, kind: PhotoKind) {
    const profile = await this.loadProfile(saverId);
    const key = profile[FIELD[kind]];
    const data = key ? await this.storage.read(key) : null;
    if (!key || !data) {
      throw new NotFoundException(
        kind === 'photo' ? 'No photo yet' : 'No national ID image yet',
      );
    }
    return { data, contentType: mimeOfKey(key) };
  }

  /** Removes the image. */
  async remove(
    saverId: string,
    kind: PhotoKind,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    const profile = await this.loadProfile(saverId);
    const field = FIELD[kind];
    const old = profile[field];
    if (!old) return;

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.saverProfile.updateMany({
        where: { id: profile.id, [field]: old },
        data: { [field]: null },
      });
      if (count === 0) {
        throw new ConflictException(
          'The image was changed at the same moment. Try again.',
        );
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: `${ACTION[kind]}_removed`,
          entityType: 'user',
          entityId: saverId,
          ipAddress,
          deviceId: actor.deviceId,
        },
        tx,
      );
    });
    await this.removeQuietly(old);
  }

  private async loadProfile(saverId: string) {
    const profile = await this.prisma.saverProfile.findFirst({
      where: { userId: saverId, user: { role: 'SAVER' } },
      select: {
        id: true,
        photoKey: true,
        nationalIdPhotoKey: true,
        registeredById: true,
        user: { select: { status: true, createdAt: true } },
      },
    });
    if (!profile) throw new NotFoundException('Saver not found');
    return profile;
  }

  /** A file left behind only wastes space, so a failure here is just logged. */
  private async removeQuietly(key: string) {
    try {
      await this.storage.remove(key);
    } catch (e) {
      this.logger.warn(`Could not delete ${key}: ${(e as Error).message}`);
    }
  }
}
