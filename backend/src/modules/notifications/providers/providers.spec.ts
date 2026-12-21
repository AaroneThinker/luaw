import { FcmPushProvider, toResults } from './push.provider.js';
import { AfricasTalkingSmsProvider, readAtResponse } from './sms.provider.js';

const config = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] }) as any;

describe("Africa's Talking", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterAll(() => vi.unstubAllGlobals());

  it('is off without credentials', () => {
    expect(new AfricasTalkingSmsProvider(config({})).enabled).toBe(false);
    expect(
      new AfricasTalkingSmsProvider(
        config({ AT_USERNAME: 'x', AT_API_KEY: '' }),
      ).enabled,
    ).toBe(false);
  });

  it('posts the message with the sender id, to the sandbox for "sandbox"', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        SMSMessageData: {
          Message: 'Sent to 1/1',
          Recipients: [
            { statusCode: 101, status: 'Success', messageId: 'ATXid_1' },
          ],
        },
      }),
    });
    const sms = new AfricasTalkingSmsProvider(
      config({
        AT_USERNAME: 'sandbox',
        AT_API_KEY: 'key',
        AT_SENDER_ID: 'LUAW',
      }),
    );

    expect(await sms.send('+256700000001', 'Hello')).toEqual({
      ok: true,
      messageId: 'ATXid_1',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://api.sandbox.africastalking.com/version1/messaging',
    );
    expect(init.headers.apiKey).toBe('key');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      username: 'sandbox',
      to: '+256700000001',
      message: 'Hello',
      from: 'LUAW',
    });
  });

  it('throws on an HTTP error so the delivery is tried again', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 });
    const sms = new AfricasTalkingSmsProvider(
      config({ AT_USERNAME: 'luaw', AT_API_KEY: 'key' }),
    );
    await expect(sms.send('+256700000001', 'Hi')).rejects.toThrow('HTTP 401');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.africastalking.com/version1/messaging',
    );
  });

  it('tells permanent errors from ones worth retrying', () => {
    const answer = (statusCode: number, status: string) =>
      readAtResponse({
        SMSMessageData: { Recipients: [{ statusCode, status }] },
      });
    expect(answer(403, 'InvalidPhoneNumber')).toEqual({
      ok: false,
      permanent: true,
      error: '403 InvalidPhoneNumber',
    });
    expect(answer(405, 'InsufficientBalance')).toMatchObject({
      ok: false,
      permanent: false,
    });
    expect(
      readAtResponse({ SMSMessageData: { Message: 'InvalidSenderId' } }),
    ).toEqual({ ok: false, error: 'InvalidSenderId' });
  });
});

describe('FCM', () => {
  it('is off without a credentials file', () => {
    expect(new FcmPushProvider(config({})).enabled).toBe(false);
  });

  it("refuses to start with a file it can't read", () => {
    expect(
      () =>
        new FcmPushProvider(
          config({ FIREBASE_CREDENTIALS_FILE: 'no-such-file.json' }),
        ),
    ).toThrow(/FIREBASE_CREDENTIALS_FILE \(no-such-file\.json\) can't be used/);
  });

  it('pairs answers with tokens and spots dead ones', () => {
    const results = toResults(['a', 'b', 'c'], {
      responses: [
        { success: true, messageId: 'm1' },
        {
          success: false,
          error: {
            code: 'messaging/registration-token-not-registered',
            message: 'gone',
          } as any,
        },
        {
          success: false,
          error: { code: 'messaging/internal-error', message: 'oops' } as any,
        },
      ],
    });
    expect(results).toEqual([
      {
        token: 'a',
        ok: true,
        messageId: 'm1',
        invalidToken: undefined,
        error: undefined,
      },
      {
        token: 'b',
        ok: false,
        messageId: undefined,
        invalidToken: true,
        error: 'messaging/registration-token-not-registered: gone',
      },
      {
        token: 'c',
        ok: false,
        messageId: undefined,
        invalidToken: false,
        error: 'messaging/internal-error: oops',
      },
    ]);
  });
});
