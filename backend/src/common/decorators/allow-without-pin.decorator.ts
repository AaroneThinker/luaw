import { SetMetadata } from '@nestjs/common';

export const ALLOW_WITHOUT_PIN_KEY = 'allowWithoutPin';

/**
 * Lets an Admin on a linked device call this route before choosing a PIN.
 * Every other route refuses them (403) until they set one.
 */
export const AllowWithoutPin = () => SetMetadata(ALLOW_WITHOUT_PIN_KEY, true);
