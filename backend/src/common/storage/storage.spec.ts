import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectImageType, mimeOfKey } from './image-type.js';
import { LocalDiskStorage } from './local-disk.storage.js';

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010806000000',
  'hex',
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WEBPVP8 '),
]);

describe('detectImageType', () => {
  it('knows JPEG, PNG and WebP by their bytes', () => {
    expect(detectImageType(JPEG)?.mime).toBe('image/jpeg');
    expect(detectImageType(PNG)?.ext).toBe('png');
    expect(detectImageType(WEBP)?.ext).toBe('webp');
  });

  it('refuses anything else, whatever it is called', () => {
    expect(detectImageType(Buffer.from('%PDF-1.7'))).toBeNull();
    expect(detectImageType(Buffer.from('<svg xmlns="..."/>'))).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });

  it('reads the type back from a key', () => {
    expect(mimeOfKey('savers/x/photo-1.png')).toBe('image/png');
    expect(mimeOfKey('savers/x/photo-1.webp')).toBe('image/webp');
    expect(mimeOfKey('savers/x/photo-1.jpg')).toBe('image/jpeg');
  });
});

describe('LocalDiskStorage', () => {
  let root: string;
  let storage: LocalDiskStorage;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'luaw-uploads-'));
    storage = new LocalDiskStorage({ get: () => root } as any);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('saves, reads back and removes a file', async () => {
    const key = 'savers/abc-1/photo-123.png';
    await storage.put(key, PNG);
    expect(await storage.read(key)).toEqual(PNG);
    // No half-written leftovers beside it.
    expect(await readdir(join(root, 'savers', 'abc-1'))).toEqual([
      'photo-123.png',
    ]);

    await storage.remove(key);
    expect(await storage.read(key)).toBeNull();
    await expect(storage.remove(key)).resolves.toBeUndefined();
  });

  it('refuses keys that could leave the folder', async () => {
    for (const key of [
      '../etc/passwd.txt',
      'savers/../../x.png',
      '/abs/x.png',
      'savers\\x.png',
      'Savers/X.png',
      'savers/x',
    ]) {
      await expect(storage.put(key, PNG)).rejects.toThrow(/storage key/i);
    }
  });
});
