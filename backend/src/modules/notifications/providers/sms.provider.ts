import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SmsResult {
  ok: boolean;
  messageId?: string;
  /** Sending again won't help (bad number, blacklisted): don't retry. */
  permanent?: boolean;
  error?: string;
}

/** Sends SMS. Swapped for a fake in tests. */
export abstract class SmsProvider {
  abstract readonly enabled: boolean;
  /** Throws when the service can't be reached, so the delivery is tried again. */
  abstract send(to: string, message: string): Promise<SmsResult>;
}

/** Africa's Talking per-recipient status codes. */
const ACCEPTED = new Set([100, 101, 102]); // processed, sent, queued
const PERMANENT = new Set([
  403, // InvalidPhoneNumber
  404, // UnsupportedNumberType
  406, // UserInBlacklist
]);

interface AtResponse {
  SMSMessageData?: {
    Message?: string;
    Recipients?: { statusCode: number; status: string; messageId?: string }[];
  };
}

/** Reads Africa's Talking's answer for a message to one number. */
export function readAtResponse(json: AtResponse): SmsResult {
  const recipient = json.SMSMessageData?.Recipients?.[0];
  if (!recipient) {
    return {
      ok: false,
      error: json.SMSMessageData?.Message ?? 'No recipient in the response',
    };
  }
  if (ACCEPTED.has(recipient.statusCode)) {
    return { ok: true, messageId: recipient.messageId };
  }
  return {
    ok: false,
    permanent: PERMANENT.has(recipient.statusCode),
    error: `${recipient.statusCode} ${recipient.status}`,
  };
}

/**
 * SMS through Africa's Talking's messaging API. Switched on by AT_USERNAME
 * and AT_API_KEY; AT_USERNAME=sandbox talks to their test service.
 */
@Injectable()
export class AfricasTalkingSmsProvider extends SmsProvider {
  private readonly logger = new Logger('Sms');
  private readonly username?: string;
  private readonly apiKey?: string;
  private readonly senderId?: string;

  constructor(config: ConfigService) {
    super();
    this.username = config.get<string>('AT_USERNAME') || undefined;
    this.apiKey = config.get<string>('AT_API_KEY') || undefined;
    this.senderId = config.get<string>('AT_SENDER_ID') || undefined;
    if (!this.enabled) {
      this.logger.warn('AT_USERNAME and AT_API_KEY are not set: SMS is off');
    }
  }

  get enabled() {
    return Boolean(this.username && this.apiKey);
  }

  private get url() {
    return this.username === 'sandbox'
      ? 'https://api.sandbox.africastalking.com/version1/messaging'
      : 'https://api.africastalking.com/version1/messaging';
  }

  async send(to: string, message: string): Promise<SmsResult> {
    if (!this.username || !this.apiKey) throw new Error('SMS is off');
    const form = new URLSearchParams({
      username: this.username,
      to,
      message,
    });
    if (this.senderId) form.set('from', this.senderId);

    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        apiKey: this.apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      // Bad credentials, rate limits, outages: worth trying again later.
      throw new Error(`Africa's Talking answered HTTP ${res.status}`);
    }
    return readAtResponse((await res.json()) as AtResponse);
  }
}
