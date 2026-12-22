import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { FileStorage } from '../../common/storage/file-storage.js';
import { photoUrl, SaverPhotosService } from './saver-photos.service.js';

const SAVER = '5a7e0000-0000-4000-8000-000000000001';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const admin: AuthUser = {
  id: 'agent-1',
  role: 'ADMIN',
  username: 'agent',
  deviceId: 'dev-1',
};

/** Keeps files in memory. */
class MemoryStorage extends FileStorage {
  files = new Map<string, Buffer>();
  failPut = false;
  put = vi.fn(async (key: string, data: Buffer) => {
    if (this.failPut) throw new Error('disk full');
    this.files.set(key, data);
  });
  read = vi.fn(async (key: string) => this.files.get(key) ?? null);
  remove = vi.fn(async (key: string) => {
    this.files.delete(key);
  });
}

describe('photoUrl', () => {
  it('points at the API route, with a version that changes per upload', () => {
    expect(
      photoUrl(
        SAVER,
        'photo',
        `savers/${SAVER}/photo-1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed.jpg`,
      ),
    ).toBe(`/api/v1/savers/${SAVER}/photo?v=ab8dfbbd4bed`);
    expect(photoUrl(SAVER, 'id-photo', null)).toBeNull();
  });
});

describe('SaverPhotosService', () => {
  let prisma: any;
  let storage: MemoryStorage;
  let audit: any;
  let service: SaverPhotosService;
  let profile: Record<string, any>;

  beforeEach(() => {
    profile = {
      id: 'profile-1',
      photoKey: null,
      nationalIdPhotoKey: null,
      registeredById: 'agent-1',
      user: { status: 'ACTIVE', createdAt: new Date() },
    };
    prisma = {
      $transaction: vi.fn((fn: any) => fn(prisma)),
      saverProfile: {
        findFirst: vi.fn(async () => structuredClone(profile)),
        // Mirrors the conditional update in the database.
        updateMany: vi.fn(async ({ where, data }: any) => {
          const [field] = Object.keys(data);
          if (profile[field] !== where[field]) return { count: 0 };
          Object.assign(profile, data);
          return { count: 1 };
        }),
      },
    };
    storage = new MemoryStorage();
    audit = { record: vi.fn() };
    service = new SaverPhotosService(prisma, storage, audit);
  });

  const file = (buffer: Buffer) => ({ buffer, size: buffer.length });

  describe('upload', () => {
    it('stores the image under a new key and records it', async () => {
      const result = await service.upload(SAVER, 'photo', file(PNG), {
        actor: admin,
        ipAddress: '1.2.3.4',
      });

      expect(profile.photoKey).toMatch(
        new RegExp(`^savers/${SAVER}/photo-[0-9a-f-]{36}\\.png$`),
      );
      expect(storage.files.get(profile.photoKey)).toEqual(PNG);
      expect(result).toEqual({
        url: photoUrl(SAVER, 'photo', profile.photoKey),
        contentType: 'image/png',
        bytes: PNG.length,
      });
      expect(audit.record.mock.calls[0][0]).toMatchObject({
        actorId: 'agent-1',
        action: 'saver.photo_set',
        entityId: SAVER,
        deviceId: 'dev-1',
        after: { contentType: 'image/png', bytes: PNG.length },
      });
    });

    it('replaces the old file', async () => {
      await service.upload(SAVER, 'id-photo', file(PNG), { actor: admin });
      const first = profile.nationalIdPhotoKey;
      await service.upload(SAVER, 'id-photo', file(JPEG), { actor: admin });

      expect(profile.nationalIdPhotoKey).not.toBe(first);
      expect(profile.nationalIdPhotoKey).toMatch(/\.jpg$/);
      expect(storage.files.has(first)).toBe(false);
      expect(storage.files.size).toBe(1);
      expect(audit.record.mock.calls[1][0].action).toBe('saver.id_photo_set');
    });

    it('refuses a missing file or one that is not an image', async () => {
      await expect(
        service.upload(SAVER, 'photo', undefined, { actor: admin }),
      ).rejects.toThrow(/form field named "file"/);
      await expect(
        service.upload(SAVER, 'photo', file(Buffer.from('%PDF-1.7')), {
          actor: admin,
        }),
      ).rejects.toThrow(
        new BadRequestException('Send a JPEG, PNG or WebP image'),
      );
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('deletes the new file when saving the record fails', async () => {
      // Someone else changed it between reading and writing.
      prisma.saverProfile.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.upload(SAVER, 'photo', file(PNG), { actor: admin }),
      ).rejects.toThrow(ConflictException);
      expect(storage.files.size).toBe(0);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('lets a new sign-up add photos for 24 hours, while pending', async () => {
      profile.registeredById = null;
      profile.user = { status: 'PENDING', createdAt: new Date() };
      await service.upload(SAVER, 'photo', file(PNG), { signUp: true });
      expect(audit.record.mock.calls[0][0].actorId).toBe(SAVER);

      profile.user.createdAt = new Date(Date.now() - 25 * 3_600_000);
      await expect(
        service.upload(SAVER, 'photo', file(PNG), { signUp: true }),
      ).rejects.toThrow(ForbiddenException);

      profile.user = { status: 'ACTIVE', createdAt: new Date() };
      await expect(
        service.upload(SAVER, 'photo', file(PNG), { signUp: true }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("doesn't take sign-up uploads for savers registered by staff", async () => {
      profile.user = { status: 'PENDING', createdAt: new Date() };
      await expect(
        service.upload(SAVER, 'photo', file(PNG), { signUp: true }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuses deactivated or unknown savers', async () => {
      profile.user.status = 'DEACTIVATED';
      await expect(
        service.upload(SAVER, 'photo', file(PNG), { actor: admin }),
      ).rejects.toThrow(ConflictException);

      prisma.saverProfile.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.upload(SAVER, 'photo', file(PNG), { actor: admin }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('read and remove', () => {
    it('serves the stored image with its type', async () => {
      await service.upload(SAVER, 'photo', file(JPEG), { actor: admin });
      await expect(service.read(SAVER, 'photo')).resolves.toEqual({
        data: JPEG,
        contentType: 'image/jpeg',
      });
      await expect(service.read(SAVER, 'id-photo')).rejects.toThrow(
        'No national ID image yet',
      );
    });

    it('says so when the file has gone missing from storage', async () => {
      profile.photoKey = `savers/${SAVER}/photo-x.png`;
      await expect(service.read(SAVER, 'photo')).rejects.toThrow(
        'No photo yet',
      );
    });

    it('removes the image and its file', async () => {
      await service.upload(SAVER, 'photo', file(PNG), { actor: admin });
      await service.remove(SAVER, 'photo', admin);
      expect(profile.photoKey).toBeNull();
      expect(storage.files.size).toBe(0);
      expect(audit.record.mock.calls.at(-1)[0].action).toBe(
        'saver.photo_removed',
      );

      // Nothing to remove: nothing happens.
      audit.record.mockClear();
      await service.remove(SAVER, 'photo', admin);
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
