import 'reflect-metadata';
import { validateEnv } from './env.validation.js';

const base = {
  DATABASE_URL: 'mysql://user:pass@localhost:3306/luaw',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('trusts no proxy unless told how many there are', () => {
    expect(validateEnv(base).TRUST_PROXY_HOPS).toBe(0);
    expect(
      validateEnv({ ...base, TRUST_PROXY_HOPS: '1' }).TRUST_PROXY_HOPS,
    ).toBe(1);
  });

  it('refuses a proxy count that makes no sense', () => {
    expect(() => validateEnv({ ...base, TRUST_PROXY_HOPS: '-1' })).toThrow(
      /TRUST_PROXY_HOPS/,
    );
    expect(() => validateEnv({ ...base, TRUST_PROXY_HOPS: 'yes' })).toThrow(
      /TRUST_PROXY_HOPS/,
    );
  });
});
