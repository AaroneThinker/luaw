import { OneTimeCode } from '@/components/one-time-code';
import { NativeSelect } from '@/components/native-select';
import { Badge } from '@/components/ui/badge';
import { dateTime } from '@/lib/dates';
import { ROLE_LABELS, type StaffSummary } from '../users/api';
import type { Device, WithSetupCode } from './api';

type State = 'linked' | 'waiting' | 'expired' | 'deactivated';

const STATES: Record<State, { label: string; style: string }> = {
  linked: { label: 'Linked', style: 'bg-primary/10 text-primary' },
  waiting: {
    label: 'Waiting to be set up',
    style:
      'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  },
  expired: {
    label: 'Setup code expired',
    style: 'bg-destructive/10 text-destructive',
  },
  deactivated: {
    label: 'Deactivated',
    style: 'bg-muted text-muted-foreground',
  },
};

function stateOf(d: Device): State {
  if (d.status === 'DEACTIVATED') return 'deactivated';
  if (d.linked) return 'linked';
  return d.setupCodePending ? 'waiting' : 'expired';
}

/** Linked, waiting for its setup code, code expired, or deactivated. */
export function DeviceStateBadge({ device }: { device: Device }) {
  const { label, style } = STATES[stateOf(device)];
  return (
    <Badge variant="secondary" className={style}>
      {label}
    </Badge>
  );
}

/** The new setup code, shown once, and how the Admin uses it. */
export function SetupCode({ device }: { device: WithSetupCode }) {
  return (
    <OneTimeCode value={device.enrollmentCode}>
      <p>
        On the device, {device.agent.fullName} signs in with their username and
        password and enters this code. It works once, only for them, until{' '}
        {dateTime(device.enrollmentExpiresAt)}. After that the device stays
        linked and they sign in with their password or PIN.
      </p>
      <p className="mt-2">
        It is shown only now. If it is lost or expires, give a new one from the
        device&apos;s page.
      </p>
    </OneTimeCode>
  );
}

/** A select of active staff, for who uses a device. */
export function StaffSelect({
  staff,
  children,
  ...props
}: { staff: StaffSummary[] } & React.ComponentProps<typeof NativeSelect>) {
  return (
    <NativeSelect {...props}>
      {children}
      {staff.map((s) => (
        <option key={s.id} value={s.id}>
          {s.fullName}
          {s.username ? ` (${s.username})` : ''}
          {s.role === 'SUPER_ADMIN' ? ` · ${ROLE_LABELS[s.role]}` : ''}
        </option>
      ))}
    </NativeSelect>
  );
}
