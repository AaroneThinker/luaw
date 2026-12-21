import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateSaverDto, SelfRegisterDto } from './saver.dto.js';

/** Same options as the app's global ValidationPipe. */
function check<T extends object>(cls: new () => T, body: object) {
  const dto = plainToInstance(cls, body);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return { dto, failed: errors.map((e) => e.property) };
}

const valid = {
  fullName: '  Nakato Sarah ',
  phone: '+256700123456',
  username: 'Nakato.Sarah',
  password: 'a-long-passphrase',
  email: ' Sarah@Example.com',
  currencies: ['ugx', 'usd'],
};

describe('SelfRegisterDto', () => {
  it('accepts a valid sign-up and tidies it', () => {
    const { dto, failed } = check(SelfRegisterDto, valid);
    expect(failed).toEqual([]);
    expect(dto).toMatchObject({
      fullName: 'Nakato Sarah',
      username: 'nakato.sarah',
      email: 'sarah@example.com',
      currencies: ['UGX', 'USD'],
    });
  });

  it.each([
    ['phone', { phone: '0700123456' }],
    ['username', { username: 'sarah@home' }],
    ['password', { password: 'short' }],
    ['currencies', { currencies: [] }],
    ['currencies', { currencies: ['UGX', 'ugx'] }],
    ['currencies', { currencies: ['SHILLINGS'] }],
  ])('rejects a bad %s', (field, change) => {
    expect(check(SelfRegisterDto, { ...valid, ...change }).failed).toContain(
      field,
    );
  });

  it('refuses fields a saver may not set', () => {
    expect(
      check(SelfRegisterDto, { ...valid, status: 'ACTIVE' }).failed,
    ).toContain('status');
  });
});

describe('CreateSaverDto', () => {
  const { password: _, username: __, ...admin } = valid;

  it('lets the username be left out and takes field details', () => {
    const { dto, failed } = check(CreateSaverDto, {
      ...admin,
      idempotencyKey: '7d9f8a52-1d3e-4c1b-9a6e-1f2b3c4d5e6f',
      latitude: '0.3476',
      longitude: 32.5825,
      registeredAt: '2026-12-21T09:15:00Z',
      nfcCardUid: '04:a2:3b:1c',
    });
    expect(failed).toEqual([]);
    expect(dto.latitude).toBe(0.3476);
    expect(dto.nfcCardUid).toBe('04:A2:3B:1C');
  });

  it('rejects GPS out of range', () => {
    expect(check(CreateSaverDto, { ...admin, latitude: 123 }).failed).toContain(
      'latitude',
    );
  });

  it('does not take a password: the saver sets their own', () => {
    expect(check(CreateSaverDto, { ...admin, password: 'x' }).failed).toContain(
      'password',
    );
  });
});
