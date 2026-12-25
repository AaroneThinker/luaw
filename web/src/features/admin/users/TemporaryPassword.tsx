import { OneTimeCode } from '@/components/one-time-code';

/**
 * A temporary password, shown this once: the API never gives it again.
 * The person must choose their own password when they first sign in.
 */
export function TemporaryPassword({
  name,
  password,
}: {
  name: string;
  password: string;
}) {
  return (
    <OneTimeCode value={password}>
      Give it to {name} in person, not by message. It is shown only now: once
      you leave, nobody can see it again. They choose their own password when
      they first sign in.
    </OneTimeCode>
  );
}
