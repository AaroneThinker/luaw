import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { assertValidKey, FileStorage } from './file-storage.js';

/** Files in a folder on the server (UPLOADS_DIR). */
@Injectable()
export class LocalDiskStorage extends FileStorage {
  private readonly root: string;

  constructor(config: ConfigService) {
    super();
    this.root = resolve(config.get<string>('UPLOADS_DIR', './uploads'));
  }

  async put(key: string, data: Buffer) {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    // Written beside it first, so a reader never sees half a file.
    const partial = `${path}.${randomUUID()}.part`;
    await writeFile(partial, data);
    await rename(partial, path);
  }

  async read(key: string) {
    try {
      return await readFile(this.pathOf(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  async remove(key: string) {
    await rm(this.pathOf(key), { force: true });
  }

  private pathOf(key: string) {
    assertValidKey(key);
    const path = join(this.root, ...key.split('/'));
    // The key pattern already rules out "..", this is a second lock.
    if (!path.startsWith(this.root + sep)) {
      throw new Error(`Storage key outside the uploads folder: ${key}`);
    }
    return path;
  }
}
