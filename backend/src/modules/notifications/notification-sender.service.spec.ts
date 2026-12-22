import {
  backoffMs,
  BATCH,
  MAX_ATTEMPTS,
  NotificationSender,
} from './notification-sender.service.js';

const config = {
  get: (key: string, fallback: string) =>
    key === 'ORGANISATION_NAME' ? 'Kawempe Savers' : fallback,
} as any;

const row = (overrides: object = {}) => ({
  id: 'd-1',
  notificationId: 'n-1',
  userId: 'saver-1',
  channel: 'PUSH',
  destination: null,
  title: 'Savings received',
  body: 'UGX 50,000 received. New balance: UGX 350,000. Receipt no. RC-1',
  data: { type: 'collection_recorded', collectionId: 'c-1', amount: 5 },
  status: 'PENDING',
  attempts: 0,
  nextAttemptAt: new Date(),
  claimToken: 'claim',
  lastError: null,
  providerMessageId: null,
  sentAt: null,
  createdAt: new Date(),
  ...overrides,
});

describe('NotificationSender', () => {
  const prisma = {
    notificationDelivery: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    deviceToken: { findMany: vi.fn(), deleteMany: vi.fn() },
  } as any;
  const push = { enabled: true, send: vi.fn() } as any;
  const sms = { enabled: true, send: vi.fn() } as any;
  const sender = new NotificationSender(prisma, push, sms, config);

  /** The rows "claimed" this round. */
  const due = (...rows: object[]) => {
    prisma.notificationDelivery.findMany
      .mockResolvedValueOnce(rows.map((r: any) => ({ id: r.id })))
      .mockResolvedValueOnce(rows);
  };
  /** The data the row was finished with. */
  const finished = (i = 0) => {
    const calls = prisma.notificationDelivery.updateMany.mock.calls;
    // calls[0] is the claim.
    return calls[i + 1][0];
  };

  beforeEach(() => {
    vi.clearAllMocks();
    push.enabled = true;
    sms.enabled = true;
    prisma.notificationDelivery.updateMany.mockResolvedValue({ count: 1 });
    prisma.deviceToken.findMany.mockResolvedValue([
      { token: 'tok-a' },
      { token: 'tok-b' },
    ]);
  });

  it('does nothing when nothing is due', async () => {
    prisma.notificationDelivery.findMany.mockResolvedValueOnce([]);
    expect(await sender.runOnce()).toBe(0);
    expect(prisma.notificationDelivery.updateMany).not.toHaveBeenCalled();
  });

  it('claims due rows with a token so no other server sends them', async () => {
    const now = new Date('2026-12-21T10:00:00Z');
    due(row());
    push.send.mockResolvedValue([
      { token: 'tok-a', ok: true, messageId: 'm1' },
    ]);

    await sender.runOnce(now);

    const claim = prisma.notificationDelivery.updateMany.mock.calls[0][0];
    expect(claim.where).toEqual({
      id: { in: ['d-1'] },
      status: 'PENDING',
      nextAttemptAt: { lte: now },
    });
    // Leased for two minutes, in case this server stops halfway.
    expect(claim.data.nextAttemptAt).toEqual(new Date('2026-12-21T10:02:00Z'));
    const token = claim.data.claimToken;
    expect(prisma.notificationDelivery.findMany.mock.calls[1][0]).toEqual({
      where: { claimToken: token },
    });
    // Finishing only touches rows still held with that token.
    expect(finished().where).toEqual({ id: 'd-1', claimToken: token });
  });

  it('pushes to every app the user is signed in to, data as strings', async () => {
    due(row());
    push.send.mockResolvedValue([
      { token: 'tok-a', ok: true, messageId: 'm1' },
      { token: 'tok-b', ok: true, messageId: 'm2' },
    ]);

    await sender.runOnce();

    expect(push.send).toHaveBeenCalledWith(['tok-a', 'tok-b'], {
      title: 'Savings received',
      body: 'UGX 50,000 received. New balance: UGX 350,000. Receipt no. RC-1',
      data: {
        type: 'collection_recorded',
        collectionId: 'c-1',
        amount: '5',
      },
    });
    expect(finished().data).toMatchObject({
      status: 'SENT',
      attempts: 1,
      providerMessageId: 'm1',
      claimToken: null,
    });
  });

  it('drops tokens of removed apps, and skips when none are left', async () => {
    due(row());
    push.send.mockResolvedValue([
      { token: 'tok-a', ok: false, invalidToken: true, error: 'gone' },
      { token: 'tok-b', ok: false, invalidToken: true, error: 'gone' },
    ]);

    await sender.runOnce();

    expect(prisma.deviceToken.deleteMany).toHaveBeenCalledWith({
      where: { token: { in: ['tok-a', 'tok-b'] } },
    });
    expect(finished().data).toMatchObject({ status: 'SKIPPED' });
  });

  it('skips push for someone not signed in to the app', async () => {
    due(row());
    prisma.deviceToken.findMany.mockResolvedValue([]);
    await sender.runOnce();
    expect(push.send).not.toHaveBeenCalled();
    expect(finished().data).toMatchObject({
      status: 'SKIPPED',
      lastError: 'Not signed in to the app anywhere',
    });
  });

  it('skips when push is not set up', async () => {
    push.enabled = false;
    due(row());
    await sender.runOnce();
    expect(finished().data.status).toBe('SKIPPED');
  });

  it('sends SMS to the saved number, with the organisation name', async () => {
    due(row({ channel: 'SMS', destination: '+256700000001', title: null }));
    sms.send.mockResolvedValue({ ok: true, messageId: 'ATXid_1' });

    await sender.runOnce();

    expect(sms.send).toHaveBeenCalledWith(
      '+256700000001',
      'Kawempe Savers: UGX 50,000 received. New balance: UGX 350,000. Receipt no. RC-1',
    );
    expect(finished().data).toMatchObject({
      status: 'SENT',
      providerMessageId: 'ATXid_1',
    });
  });

  it('wipes a one-time code once it is sent, but keeps it for another try', async () => {
    const otp = {
      channel: 'SMS',
      destination: '+256700000001',
      body: 'Your code is 482913.',
      data: { sensitive: true },
    };
    due(row(otp), row({ ...otp, id: 'd-2' }));
    sms.send
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, error: '500 InternalServerError' });

    await sender.runOnce();

    expect(finished(0).data).toMatchObject({
      status: 'SENT',
      body: '[one-time code, hidden]',
    });
    expect(finished(1).data.status).toBe('PENDING');
    expect(finished(1).data).not.toHaveProperty('body');
  });

  it('gives up at once on a permanent SMS error', async () => {
    due(row({ channel: 'SMS', destination: '+256700000001' }));
    sms.send.mockResolvedValue({
      ok: false,
      permanent: true,
      error: '403 InvalidPhoneNumber',
    });
    await sender.runOnce();
    expect(finished().data).toMatchObject({
      status: 'FAILED',
      attempts: 1,
      lastError: '403 InvalidPhoneNumber',
    });
  });

  it('tries again later when the provider is down, waiting longer each time', async () => {
    const before = Date.now();
    due(row({ channel: 'SMS', destination: '+256700000001', attempts: 2 }));
    sms.send.mockRejectedValue(new Error('fetch failed'));

    await sender.runOnce();

    const { data } = finished();
    expect(data).toMatchObject({
      status: 'PENDING',
      attempts: 3,
      lastError: 'fetch failed',
      claimToken: null,
    });
    expect(data.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(
      before + backoffMs(3),
    );
  });

  it(`fails after ${MAX_ATTEMPTS} tries`, async () => {
    due(row({ attempts: MAX_ATTEMPTS - 1 }));
    push.send.mockRejectedValue(new Error('unavailable'));
    await sender.runOnce();
    expect(finished().data).toMatchObject({
      status: 'FAILED',
      attempts: MAX_ATTEMPTS,
    });
  });

  it('keeps going through the rest when one row fails', async () => {
    due(
      row({ id: 'd-1' }),
      row({ id: 'd-2', channel: 'SMS', destination: '+256700000002' }),
    );
    push.send.mockRejectedValue(new Error('unavailable'));
    sms.send.mockResolvedValue({ ok: true });
    await sender.runOnce();
    expect(finished(0).data.status).toBe('PENDING');
    expect(finished(1).data.status).toBe('SENT');
  });

  it('backs off 30 s, 1 min, 2 min ... up to an hour', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([
      30_000, 60_000, 120_000, 240_000,
    ]);
    expect(backoffMs(20)).toBe(3_600_000);
  });

  it('runs one round at a time, and another while batches come back full', async () => {
    const spy = vi
      .spyOn(sender, 'runOnce')
      .mockResolvedValueOnce(BATCH)
      .mockResolvedValueOnce(3);
    await Promise.all([sender.tick(), sender.tick()]);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});
