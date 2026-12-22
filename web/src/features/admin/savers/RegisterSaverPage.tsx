import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Field } from '@/components/field';
import { LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { toInternationalPhone } from '@/lib/phone';
import { useCurrencies, useRegisterSaver, type NewSaver } from './api';

/** Optional text: blank means "not given". */
const optional = (schema: z.ZodString) =>
  z.union([z.literal(''), schema]).optional();

const phone = (what: string) =>
  z
    .string()
    .trim()
    .refine((v) => toInternationalPhone(v) !== null, {
      message: `Enter ${what} phone number, e.g. 0772 123 456 or +256 772 123 456`,
    });

const schema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Enter the full name')
      .max(150, 'Keep the name under 150 characters'),
    phone: phone("the saver's"),
    currencies: z
      .array(z.string())
      .min(1, 'Choose at least one currency to save in'),
    preferredCurrency: z.string().optional(),
    username: optional(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(
          /^[a-z0-9._]{3,50}$/,
          '3-50 characters: letters, digits, dot or underscore',
        ),
    ),
    email: optional(z.string().trim().email('Enter a valid email address')),
    nationalId: optional(
      z.string().trim().min(5, 'At least 5 characters').max(30, 'At most 30'),
    ),
    area: optional(
      z.string().trim().min(2, 'At least 2 characters').max(100, 'At most 100'),
    ),
    nextOfKinName: optional(
      z.string().trim().min(2, 'At least 2 characters').max(150, 'At most 150'),
    ),
    nextOfKinPhone: z
      .string()
      .trim()
      .refine((v) => v === '' || toInternationalPhone(v) !== null, {
        message: 'Enter a phone number, e.g. 0772 123 456',
      })
      .optional(),
    nextOfKinRelationship: optional(
      z.string().trim().min(2, 'At least 2 characters').max(50, 'At most 50'),
    ),
  })
  .refine(
    (v) => !v.preferredCurrency || v.currencies.includes(v.preferredCurrency),
    {
      path: ['preferredCurrency'],
      message: 'Choose one of the currencies above',
    },
  );
type Values = z.input<typeof schema>;

/** Drops blank optional fields and puts phones in international format. */
function toBody(v: z.output<typeof schema>): NewSaver {
  const body: NewSaver = {
    fullName: v.fullName,
    phone: toInternationalPhone(v.phone)!,
    currencies: v.currencies,
  };
  if (v.currencies.length > 1 && v.preferredCurrency) {
    body.preferredCurrency = v.preferredCurrency;
  }
  if (v.username) body.username = v.username;
  if (v.email) body.email = v.email.toLowerCase();
  if (v.nationalId) body.nationalId = v.nationalId.toUpperCase();
  if (v.area) body.area = v.area;
  if (v.nextOfKinName) body.nextOfKinName = v.nextOfKinName;
  if (v.nextOfKinPhone) {
    body.nextOfKinPhone = toInternationalPhone(v.nextOfKinPhone)!;
  }
  if (v.nextOfKinRelationship) {
    body.nextOfKinRelationship = v.nextOfKinRelationship;
  }
  return body;
}

export function RegisterSaverPage() {
  const currencies = useCurrencies();
  const registerSaver = useRegisterSaver();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { currencies: ['UGX'] },
  });
  const chosen = useWatch({ control, name: 'currencies' }) ?? [];

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saver = await registerSaver.mutateAsync(toBody(values));
      toast.success(
        `${saver.fullName} registered. Customer number ${saver.customerNumber}.`,
      );
      navigate(`/admin/savers/${saver.id}`, { replace: true });
    } catch {
      // Shown from registerSaver.error below.
    }
  });

  const text = (
    name: Exclude<keyof Values, 'currencies'>,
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
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/admin/savers"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Savers
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Register a saver
        </h1>
        <p className="text-sm text-muted-foreground">
          The saver is active at once, with one account per currency. They set
          their own password with a code sent to their phone before they first
          sign in to the app.
        </p>
      </div>

      <form onSubmit={onSubmit} noValidate className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>The saver</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {text('fullName', 'Full name', { autoComplete: 'off' })}
            </div>
            {text(
              'phone',
              'Phone',
              { type: 'tel', inputMode: 'tel', placeholder: '0772 123 456' },
              'Savers get SMS receipts and codes on this number.',
            )}
            {text('nationalId', 'National ID (optional)', {
              className: 'uppercase',
            })}
            {text('area', 'Area (optional)', { placeholder: 'e.g. Kawempe' })}
            {text('email', 'Email (optional)', {
              type: 'email',
              autoComplete: 'off',
            })}
            {text(
              'username',
              'Username (optional)',
              { autoComplete: 'off' },
              'Left blank, it is made from the customer number.',
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Savings accounts</CardTitle>
            <CardDescription>
              One account is opened in each currency you choose. You can open
              more later.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {currencies.isPending && <Skeleton className="h-9 w-64" />}
            {currencies.isError && <LoadError error={currencies.error} />}
            {currencies.data && (
              <fieldset
                className="space-y-2"
                aria-describedby={
                  errors.currencies ? 'currencies-error' : undefined
                }
              >
                <legend className="sr-only">Currencies</legend>
                <div className="flex flex-wrap gap-3">
                  {currencies.data.map((c) => (
                    <label
                      key={c.code}
                      className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/5"
                    >
                      <input
                        type="checkbox"
                        value={c.code}
                        className="size-4 accent-primary"
                        {...register('currencies')}
                      />
                      <span className="font-medium">{c.code}</span>
                      <span className="text-muted-foreground">{c.name}</span>
                    </label>
                  ))}
                </div>
                {errors.currencies && (
                  <p id="currencies-error" className="text-sm text-destructive">
                    {errors.currencies.message}
                  </p>
                )}
              </fieldset>
            )}
            {chosen.length > 1 && (
              <Field
                id="preferredCurrency"
                label="Main currency"
                hint="Shown first in the saver's app."
                error={errors.preferredCurrency?.message}
              >
                {({ id, describedBy }) => (
                  <select
                    id={id}
                    aria-describedby={describedBy}
                    className="h-9 w-40 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    {...register('preferredCurrency')}
                  >
                    {chosen.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Next of kin (optional)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {text('nextOfKinName', "Next of kin's name", {
                autoComplete: 'off',
              })}
            </div>
            {text('nextOfKinPhone', "Next of kin's phone", {
              type: 'tel',
              inputMode: 'tel',
            })}
            {text('nextOfKinRelationship', 'Relationship to the saver', {
              placeholder: 'e.g. Brother',
            })}
          </CardContent>
        </Card>

        {registerSaver.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {errorMessage(registerSaver.error)}
            </AlertDescription>
          </Alert>
        )}

        <div className="flex gap-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Registering…' : 'Register saver'}
          </Button>
          <Button variant="outline" asChild>
            <Link to="/admin/savers">Cancel</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}
