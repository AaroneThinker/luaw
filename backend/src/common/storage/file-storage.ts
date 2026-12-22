/**
 * Where uploaded files are kept. Keys are made by the server only, e.g.
 * `savers/<id>/photo-<uuid>.jpg`, never taken from a request.
 *
 * Files are on local disk for now (LocalDiskStorage); an S3-compatible
 * driver can replace it here without changing the code that uses it.
 */
export abstract class FileStorage {
  /** Saves the file, replacing any file with the same key. */
  abstract put(key: string, data: Buffer): Promise<void>;
  /** The file, or null when there is none. */
  abstract read(key: string): Promise<Buffer | null>;
  /** Deletes the file. Does nothing when there is none. */
  abstract remove(key: string): Promise<void>;
}

/** Lower-case letters, digits, dashes and dots in /-separated parts. */
const KEY_PATTERN = /^[a-z0-9-]+(\/[a-z0-9-]+)*\/[a-z0-9-]+\.[a-z0-9]+$/;

export function assertValidKey(key: string) {
  if (!KEY_PATTERN.test(key)) throw new Error(`Invalid storage key: ${key}`);
}
