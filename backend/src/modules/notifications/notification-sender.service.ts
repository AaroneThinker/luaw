import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import type { NotificationDelivery } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { HIDDEN_BODY, isSensitive } from './sensitive.js';
import { PushProvider } from './providers/push.provider.js';
import { SmsProvider } from './providers/sms.provider.js';

/** Rows taken per round. */
export const BATCH = 50;
/** Tries before a delivery is given up as FAILED. */
export const MAX_ATTEMPTS = 6;
/** How long a sender may hold rows before another one may take them. */
const LEASE_MS = 2 * 60_000;

/** Wait before try number `attempts + 1`: 30 s, 1 min, 2 min, ... up to 1 hour. */
export function backoffMs(attempts: number) {
  return Math.min(30_000 * 2 ** Math.max(attempts - 1, 0), 60 * 60_000);
}

type Outcome =
  | { kind: 'sent'; providerMessageId?: string }
  | { kind: 'skipped'; reason: string }
  | { kind: 'failed'; error: string }
  | { kind: 'retry'; error: string };

/**
 * Sends the push and SMS outbox (NotificationDelivery). Every few seconds,
 * and shortly after something new is queued, it takes due PENDING rows,
 * sends them, and records the result. Failures that may pass (network,
 * provider outage) are tried again with growing waits; after MAX_ATTEMPTS,
 * or on a permanent error such as an invalid number, the row is FAILED.
 *
 * Rows are taken with a claim token, so several API servers can run this
 * side by side without sending anything twice. A server that stops halfway
 * leaves its rows PENDING; another takes them once the lease runs out.
 */
@Injectable()
export class NotificationSender implements OnApplicationShutdown {
  private readonly logger = new Logger('NotificationSender');
  private readonly organisation: string;
  private running = false;
  private kickTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushProvider,
    private readonly sms: SmsProvider,
    config: ConfigService,
  ) {
    this.organisation = config.get<string>('ORGANISATION_NAME', 'LUAW Savings');
  }

  /**
   * Asks for a round soon. Called right after something is queued; the
   * short wait lets the transaction that queued it commit first. Anything
   * not yet committed is picked up by the next regular round.
   */
  kick() {
    if (this.kickTimer) return;
    this.kickTimer = setTimeout(() => {
      this.kickTimer = undefined;
      void this.tick();
    }, 1_000);
    this.kickTimer.unref();
  }

  @Interval('notification-sender', 5_000)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      // Keep going while full batches come back.
      while ((await this.runOnce()) === BATCH);
    } catch (err) {
      this.logger.error(`Sending round failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  onApplicationShutdown() {
    clearTimeout(this.kickTimer);
  }

  /** One round: claim up to BATCH due rows and send them. Returns how many were due. */
  async runOnce(now = new Date()): Promise<number> {
    const due = await this.prisma.notificationDelivery.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: BATCH,
      select: { id: true },
    });
    if (due.length === 0) return 0;

    const claimToken = randomUUID();
    // Only rows still due are taken: another server may have got some first.
    await this.prisma.notificationDelivery.updateMany({
      where: {
        id: { in: due.map((d) => d.id) },
        status: 'PENDING',
        nextAttemptAt: { lte: now },
      },
      data: { claimToken, nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
    });
    const claimed = await this.prisma.notificationDelivery.findMany({
      where: { claimToken },
    });

    for (const row of claimed) {
      let outcome: Outcome;
      try {
        outcome =
          row.channel === 'SMS'
            ? await this.sendSms(row)
            : await this.sendPush(row);
      } catch (err) {
        outcome = { kind: 'retry', error: (err as Error).message };
      }
      await this.finish(row, outcome, claimToken);
    }
    return due.length;
  }

  private async sendSms(row: NotificationDelivery): Promise<Outcome> {
    if (!this.sms.enabled) {
      return {
        kind: 'skipped',
        reason: 'SMS is off (AT_USERNAME, AT_API_KEY)',
      };
    }
    if (!row.destination) return { kind: 'failed', error: 'No phone number' };
    const result = await this.sms.send(
      row.destination,
      `${this.organisation}: ${row.body}`,
    );
    if (result.ok) return { kind: 'sent', providerMessageId: result.messageId };
    const error = result.error ?? 'Not sent';
    return result.permanent
      ? { kind: 'failed', error }
      : { kind: 'retry', error };
  }

  private async sendPush(row: NotificationDelivery): Promise<Outcome> {
    if (!this.push.enabled) {
      return {
        kind: 'skipped',
        reason: 'Push is off (FIREBASE_CREDENTIALS_FILE)',
      };
    }
    const tokens = row.userId
      ? await this.prisma.deviceToken.findMany({
          where: { userId: row.userId },
          select: { token: true },
        })
      : [];
    if (tokens.length === 0) {
      return { kind: 'skipped', reason: 'Not signed in to the app anywhere' };
    }

    const results = await this.push.send(
      tokens.map((t) => t.token),
      {
        title: row.title ?? this.organisation,
        body: row.body,
        data: asStrings(row.data),
      },
    );
    const dead = results.filter((r) => r.invalidToken).map((r) => r.token);
    if (dead.length > 0) {
      await this.prisma.deviceToken.deleteMany({
        where: { token: { in: dead } },
      });
    }
    const sent = results.find((r) => r.ok);
    if (sent) return { kind: 'sent', providerMessageId: sent.messageId };
    if (dead.length === results.length) {
      return { kind: 'skipped', reason: 'The app was removed or signed out' };
    }
    return {
      kind: 'retry',
      error: results.find((r) => r.error)?.error ?? 'Not sent',
    };
  }

  private async finish(
    row: NotificationDelivery,
    outcome: Outcome,
    claimToken: string,
  ) {
    const attempts = row.attempts + 1;
    const done = { claimToken: null };
    let data;
    switch (outcome.kind) {
      case 'sent':
        data = {
          ...done,
          status: 'SENT' as const,
          attempts,
          sentAt: new Date(),
          providerMessageId: outcome.providerMessageId ?? null,
          lastError: null,
        };
        break;
      case 'skipped':
        data = {
          ...done,
          status: 'SKIPPED' as const,
          lastError: outcome.reason,
        };
        break;
      case 'failed':
        data = {
          ...done,
          status: 'FAILED' as const,
          attempts,
          lastError: clip(outcome.error),
        };
        break;
      case 'retry':
        data =
          attempts >= MAX_ATTEMPTS
            ? {
                ...done,
                status: 'FAILED' as const,
                attempts,
                lastError: clip(outcome.error),
              }
            : {
                ...done,
                status: 'PENDING' as const,
                attempts,
                nextAttemptAt: new Date(Date.now() + backoffMs(attempts)),
                lastError: clip(outcome.error),
              };
        if (data.status === 'FAILED') {
          this.logger.warn(
            `${row.channel} ${row.id} failed after ${attempts} tries: ${outcome.error}`,
          );
        }
        break;
    }
    // A one-time code isn't kept once nothing more will be sent.
    const wipe = data.status !== 'PENDING' && isSensitive(row.data);
    // Only while the row is still ours.
    await this.prisma.notificationDelivery.updateMany({
      where: { id: row.id, claimToken },
      data: wipe ? { ...data, body: HIDDEN_BODY } : data,
    });
  }
}

const clip = (text: string) => text.slice(0, 500);

/** FCM data values must all be strings. */
function asStrings(data: unknown): Record<string, string> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) continue;
    out[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  return out;
}
