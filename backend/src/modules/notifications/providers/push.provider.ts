import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { cert, initializeApp, type App } from 'firebase-admin/app';
import {
  getMessaging,
  type BatchResponse,
  type Messaging,
} from 'firebase-admin/messaging';

export interface PushMessage {
  title: string;
  body: string;
  /** FCM data values must be strings. */
  data: Record<string, string>;
}

/** What happened for one app token. */
export interface PushResult {
  token: string;
  ok: boolean;
  messageId?: string;
  /** The app was removed or signed out: drop the token. */
  invalidToken?: boolean;
  error?: string;
}

/** Sends push notifications to app tokens. Swapped for a fake in tests. */
export abstract class PushProvider {
  abstract readonly enabled: boolean;
  /** Throws when the service can't be reached at all, so the delivery is tried again. */
  abstract send(tokens: string[], message: PushMessage): Promise<PushResult[]>;
}

/** FCM error codes meaning the token is dead for good. */
const DEAD_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/** Pairs FCM's answers with the tokens they belong to (same order). */
export function toResults(
  tokens: string[],
  batch: Pick<BatchResponse, 'responses'>,
): PushResult[] {
  return batch.responses.map((r, i) => ({
    token: tokens[i],
    ok: r.success,
    messageId: r.messageId,
    invalidToken: r.error ? DEAD_TOKEN.has(r.error.code) : undefined,
    error: r.error ? `${r.error.code}: ${r.error.message}` : undefined,
  }));
}

/**
 * Firebase Cloud Messaging through the firebase-admin SDK. Switched on by
 * FIREBASE_CREDENTIALS_FILE (a service account JSON); a file that can't be
 * read stops the API from starting rather than failing quietly later.
 */
@Injectable()
export class FcmPushProvider extends PushProvider {
  private readonly logger = new Logger('Push');
  private readonly messaging?: Messaging;

  constructor(config: ConfigService) {
    super();
    const file = config.get<string>('FIREBASE_CREDENTIALS_FILE') || undefined;
    if (!file) {
      this.logger.warn('FIREBASE_CREDENTIALS_FILE is not set: push is off');
      return;
    }
    let app: App;
    try {
      const account = JSON.parse(readFileSync(file, 'utf8')) as object;
      app = initializeApp({ credential: cert(account) }, 'luaw-push');
    } catch (err) {
      throw new Error(
        `FIREBASE_CREDENTIALS_FILE (${file}) can't be used: ${(err as Error).message}`,
      );
    }
    this.messaging = getMessaging(app);
  }

  get enabled() {
    return this.messaging !== undefined;
  }

  async send(tokens: string[], message: PushMessage): Promise<PushResult[]> {
    if (!this.messaging) throw new Error('Push is off');
    const batch = await this.messaging.sendEachForMulticast({
      tokens,
      notification: { title: message.title, body: message.body },
      data: message.data,
      android: { priority: 'high' },
    });
    return toResults(tokens, batch);
  }
}
