import { z } from 'zod';
import { toInternationalPhone } from '@/lib/phone';
import type { AdminDetails } from './api';

/** An Admin's details, as typed. The rules match the API's. */
export const adminSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter the full name')
    .max(150, 'Keep the name under 150 characters'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9._]{3,50}$/,
      '3-50 characters: letters, digits, dot or underscore',
    ),
  phone: z
    .string()
    .trim()
    .refine((v) => toInternationalPhone(v) !== null, {
      message: 'Enter a phone number, e.g. 0772 123 456 or +256 772 123 456',
    }),
  email: z.union([
    z.literal(''),
    z.string().trim().email('Enter a valid email address'),
  ]),
});

export type AdminValues = z.input<typeof adminSchema>;
export type AdminOutput = z.output<typeof adminSchema>;

/** Phone in international format, email in lower case, a blank email left out. */
export function toAdminDetails(v: AdminOutput): AdminDetails {
  const body: AdminDetails = {
    fullName: v.fullName,
    username: v.username,
    phone: toInternationalPhone(v.phone)!,
  };
  if (v.email) body.email = v.email.toLowerCase();
  return body;
}
