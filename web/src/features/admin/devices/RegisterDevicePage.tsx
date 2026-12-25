import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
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
import {
  DEVICE_TYPE_LABELS,
  deviceName,
  useActiveStaff,
  useRegisterDevice,
  type NewDevice,
  type WithSetupCode,
} from './api';
import { SetupCode, StaffSelect } from './DeviceBits';

const optional = (max: number) =>
  z.union([
    z.literal(''),
    z.string().trim().max(max, `At most ${max} characters`),
  ]);

const schema = z.object({
  agentId: z.string().min(1, 'Choose who will use it'),
  type: z.enum(['PHONE', 'POS_TERMINAL']),
  serialNumber: z
    .string()
    .trim()
    .min(3, 'Enter the serial number (at least 3 characters)')
    .max(100, 'At most 100 characters'),
  label: optional(100),
  vendor: optional(50),
  model: optional(50),
});
type Values = z.input<typeof schema>;

function toBody(v: z.output<typeof schema>): NewDevice {
  const body: NewDevice = {
    agentId: v.agentId,
    type: v.type,
    serialNumber: v.serialNumber,
  };
  if (v.label) body.label = v.label;
  if (v.vendor) body.vendor = v.vendor;
  if (v.model) body.model = v.model;
  return body;
}

/**
 * Super Admin: register a phone or POS terminal for an Admin. The API gives
 * back a one-time setup code; the Admin enters it on the device to link it.
 */
export function RegisterDevicePage() {
  const [params] = useSearchParams();
  const staff = useActiveStaff();
  const registerDevice = useRegisterDevice();
  const [registered, setRegistered] = useState<WithSetupCode | null>(null);
  const blank: Values = {
    agentId: params.get('agent') ?? '',
    type: 'POS_TERMINAL',
    serialNumber: '',
    label: '',
    vendor: '',
    model: '',
  };
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: blank,
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      setRegistered(await registerDevice.mutateAsync(toBody(values)));
    } catch {
      // Shown from registerDevice.error below.
    }
  });

  const text = (
    name: 'serialNumber' | 'label' | 'vendor' | 'model',
    label: string,
    placeholder?: string,
    hint?: string,
  ) => (
    <Field id={name} label={label} hint={hint} error={errors[name]?.message}>
      {({ id, describedBy }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={!!errors[name]}
          autoComplete="off"
          placeholder={placeholder}
          {...register(name)}
        />
      )}
    </Field>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/admin/devices"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Devices
      </Link>

      {registered ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="text-xl font-semibold">
                {deviceName(registered)} is registered
              </h1>
            </CardTitle>
            <CardDescription>
              Setup code for {registered.agent.fullName}:
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <SetupCode device={registered} />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to={`/admin/devices/${registered.id}`}>
                  Open the device&apos;s page
                </Link>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setRegistered(null);
                  registerDevice.reset();
                  reset(blank);
                }}
              >
                Register another device
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Register a device
            </h1>
            <p className="text-sm text-muted-foreground">
              You&apos;ll get a setup code. The Admin enters it on the device
              the first time they sign in there, within 24 hours.
            </p>
          </div>

          <form onSubmit={onSubmit} noValidate className="space-y-6">
            <Card>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field
                    id="agentId"
                    label="Who will use it"
                    error={errors.agentId?.message}
                  >
                    {({ id, describedBy }) =>
                      staff.isPending ? (
                        <Skeleton className="h-9 w-full" />
                      ) : staff.isError ? (
                        <LoadError error={staff.error} />
                      ) : (
                        <StaffSelect
                          id={id}
                          aria-describedby={describedBy}
                          aria-invalid={!!errors.agentId}
                          className="w-full"
                          staff={staff.data}
                          {...register('agentId')}
                        >
                          <option value="">Choose an Admin</option>
                        </StaffSelect>
                      )
                    }
                  </Field>
                </div>
                <Field id="type" label="Type">
                  {({ id }) => (
                    <NativeSelect
                      id={id}
                      className="w-full"
                      {...register('type')}
                    >
                      <option value="POS_TERMINAL">
                        {DEVICE_TYPE_LABELS.POS_TERMINAL}
                      </option>
                      <option value="PHONE">{DEVICE_TYPE_LABELS.PHONE}</option>
                    </NativeSelect>
                  )}
                </Field>
                {text(
                  'serialNumber',
                  'Serial number',
                  'e.g. V2S1234567890',
                  "Printed on the device's label or shown in its settings.",
                )}
                <div className="sm:col-span-2">
                  {text(
                    'label',
                    'Name (optional)',
                    'e.g. Kawempe terminal 3',
                    'What staff call it. Left blank, the serial number is shown.',
                  )}
                </div>
                {text('vendor', 'Make (optional)', 'e.g. Sunmi')}
                {text('model', 'Model (optional)', 'e.g. V2s')}
              </CardContent>
            </Card>

            {registerDevice.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {errorMessage(registerDevice.error)}
                </AlertDescription>
              </Alert>
            )}

            <div className="flex gap-2">
              <Button type="submit" disabled={isSubmitting || !staff.data}>
                {isSubmitting ? 'Registering…' : 'Register device'}
              </Button>
              <Button variant="outline" asChild>
                <Link to="/admin/devices">Cancel</Link>
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
