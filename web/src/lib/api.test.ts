import { FakeApi } from '@/test/fake-api';
import { api, errorMessage, session } from './api';
import { AxiosError } from 'axios';

const pair = (n: number) => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
});

describe('api client', () => {
  let fake: FakeApi;
  beforeEach(() => {
    session.clear();
    fake = new FakeApi().install();
  });

  it('sends the access token', async () => {
    session.save(pair(1));
    fake.on('GET /auth/me', { status: 200, data: { id: 'u1' } });
    await api.get('/auth/me');
    expect(fake.calls[0]!.auth).toBe('Bearer access-1');
  });

  it('renews an expired token once and retries the call', async () => {
    session.save(pair(1));
    fake
      .on('GET /auth/me', { status: 401 })
      .on('GET /auth/me', { status: 200, data: { id: 'u1' } })
      .on('POST /auth/refresh', { status: 200, data: pair(2) });

    const { data } = await api.get('/auth/me');

    expect(data).toEqual({ id: 'u1' });
    expect(fake.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /auth/me',
      'POST /auth/refresh',
      'GET /auth/me',
    ]);
    expect(fake.calls[1]!.body).toEqual({ refreshToken: 'refresh-1' });
    expect(fake.calls[2]!.auth).toBe('Bearer access-2');
    expect(session.refreshToken).toBe('refresh-2');
  });

  it('after a reload, renews first instead of a call sure to be refused', async () => {
    // Only the refresh token survives a reload (sessionStorage).
    sessionStorage.setItem('luaw.refreshToken', 'refresh-1');
    fake
      .on('POST /auth/refresh', { status: 200, data: pair(2) })
      .on('GET /auth/me', { status: 200, data: { id: 'u1' } });

    await api.get('/auth/me');

    expect(fake.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /auth/refresh',
      'GET /auth/me',
    ]);
    expect(fake.calls[1]!.auth).toBe('Bearer access-2');
  });

  it('shares one renewal between calls that fail together', async () => {
    session.save(pair(1));
    let firstRound = 2;
    const reply = () =>
      firstRound-- > 0 ? { status: 401 } : { status: 200, data: [] };
    fake
      .on('GET /a', reply)
      .on('GET /b', reply)
      .on('POST /auth/refresh', { status: 200, data: pair(2) });

    await Promise.all([api.get('/a'), api.get('/b')]);

    // Sending the same refresh token twice would sign the user out.
    expect(fake.calls.filter((c) => c.url === '/auth/refresh')).toHaveLength(1);
  });

  it('ends the session when the renewal is refused', async () => {
    session.save(pair(1));
    const signedOut = vi.fn();
    const stop = session.onSignedOut(signedOut);
    fake
      .on('GET /auth/me', { status: 401 })
      .on('POST /auth/refresh', { status: 401 });

    await expect(api.get('/auth/me')).rejects.toBeInstanceOf(AxiosError);
    expect(session.hasSession()).toBe(false);
    expect(signedOut).toHaveBeenCalledOnce();
    stop();
  });

  it("doesn't retry a call that fails for another reason", async () => {
    session.save(pair(1));
    fake.on('GET /x', { status: 403, data: { message: 'Not allowed' } });
    await expect(api.get('/x')).rejects.toBeInstanceOf(AxiosError);
    expect(fake.calls).toHaveLength(1);
  });
});

describe('errorMessage', () => {
  const failed = (status: number, data?: unknown) =>
    new AxiosError('x', String(status), undefined, null, {
      status,
      data,
      statusText: '',
      headers: {},
      config: {} as never,
    });

  it("shows the API's message, or its list of form problems", () => {
    expect(
      errorMessage(failed(401, { message: 'Wrong username or password' })),
    ).toBe('Wrong username or password');
    expect(
      errorMessage(
        failed(400, { message: ['amount is required', 'note is too long'] }),
      ),
    ).toBe('amount is required. note is too long');
  });

  it('explains rate limits and lost connections', () => {
    expect(errorMessage(failed(429))).toMatch(/Too many tries/);
    expect(errorMessage(new AxiosError('Network Error'))).toMatch(
      /Can't reach the server/,
    );
  });
});
