import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { Field } from '@/components/field';
import { Input } from '@/components/ui/input';
import type { AdminValues } from './admin-form';

/** Full name, username, phone and email, for adding or editing an Admin. */
export function AdminFields({
  register,
  errors,
  emailHint,
}: {
  register: UseFormRegister<AdminValues>;
  errors: FieldErrors<AdminValues>;
  emailHint?: string;
}) {
  const text = (
    name: keyof AdminValues,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
    hint?: string,
  ) => (
    <Field id={name} label={label} hint={hint} error={errors[name]?.message}>
      {({ id, describedBy }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={!!errors[name]}
          {...props}
          {...register(name)}
        />
      )}
    </Field>
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        {text('fullName', 'Full name', { autoComplete: 'off' })}
      </div>
      {text(
        'username',
        'Username',
        { autoComplete: 'off', autoCapitalize: 'none' },
        'They sign in with this, or with their email.',
      )}
      {text('phone', 'Phone', {
        type: 'tel',
        inputMode: 'tel',
        placeholder: '0772 123 456',
      })}
      <div className="sm:col-span-2">
        {text(
          'email',
          'Email (optional)',
          { type: 'email', autoComplete: 'off' },
          emailHint,
        )}
      </div>
    </div>
  );
}
