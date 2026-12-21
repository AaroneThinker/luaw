/** International format, e.g. +256700123456. The apps add the country code. */
export const PHONE = /^\+[1-9]\d{7,14}$/;
export const PHONE_MESSAGE =
  'must be in international format, e.g. +256700123456';

/** Letters, digits, dot and underscore. No "@", so it can't be mistaken for an email at login. */
export const USERNAME = /^[a-z0-9._]{3,50}$/;
export const USERNAME_MESSAGE =
  'username must be 3-50 characters: letters, digits, dot or underscore';

/** Password length rules, for every role. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
export const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
