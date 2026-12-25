import { ArrowLeft, KeyRound, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ReasonDialog } from '@/components/reason-dialog';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { dateTime, timeAgo } from '@/lib/dates';
import {
  DEVICE_TYPE_LABELS,
  deviceName,
  useActiveStaff,
  useDeactivateDevice,
  useDevice,
  useNewSetupCode,
  type Device,
} from './api';
import { DeviceStateBadge, SetupCode, StaffSelect } from './DeviceBits';

export function DevicePage() {
  const { id } = useParams<{ id: string }>();
  const device = useDevice(id!);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        to="/admin/devices"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Devices
      </Link>
      {device.isPending && <ListSkeleton rows={6} />}
      {device.isError && <LoadError error={device.error} />}
      {device.data && <DeviceDetails device={device.data} />}
    </div>
  );
}

function DeviceDetails({ device }: { device: Device }) {
  const active = device.status === 'ACTIVE';
  const deactivate = useDeactivateDevice(device.id);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {deviceName(device)}
          </h1>
          <p className="text-sm text-muted-foreground">
            {DEVICE_TYPE_LABELS[device.type]} · {device.agent.fullName}
          </p>
        </div>
        <DeviceStateBadge device={device} />
      </div>
      <Link
        to={`/admin/audit-log?entityType=device&entityId=${device.id}`}
        className="-mt-3 inline-block text-sm text-muted-foreground underline hover:text-foreground"
      >
        History of this device
      </Link>

      {!active && (
        <Alert>
          <AlertDescription>
            Deactivated
            {device.deactivatedAt && ` ${dateTime(device.deactivatedAt)}`}
            {device.deactivationReason && `: ${device.deactivationReason}`}. It
            can&apos;t sign in or record anything. Bring it back with a new
            setup code.
          </AlertDescription>
        </Alert>
      )}
      {active && !device.linked && (
        <Alert>
          <AlertDescription>
            {device.setupCodePending
              ? `Waiting for ${device.agent.fullName} to enter the setup code on the device.`
              : 'The setup code expired before it was used. Give a new one.'}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Manage this device</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <SetupCodeDialog device={device} />
          {active && (
            <ReasonDialog
              trigger="Deactivate"
              title={`Deactivate ${deviceName(device)}?`}
              description="For a lost, stolen or retired device. It is signed out at once and can't sign in or record anything. You can bring it back later with a new setup code."
              confirmLabel="Deactivate"
              pendingLabel="Deactivating…"
              placeholder="For example: lost in the field on 21 Dec"
              onConfirm={async (reason) => {
                await deactivate.mutateAsync(reason);
                toast.success(`${deviceName(device)} is deactivated.`);
              }}
            />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Device</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Row label="Type">{DEVICE_TYPE_LABELS[device.type]}</Row>
              <Row label="Serial number">{device.serialNumber}</Row>
              <Row label="Make">{device.vendor ?? '—'}</Row>
              <Row label="Model">{device.model ?? '—'}</Row>
              <Row label="Used by">
                <Link
                  to={`/admin/users/${device.agent.id}`}
                  className="underline hover:text-foreground"
                >
                  {device.agent.fullName}
                </Link>
              </Row>
              <Row label="Registered">{dateTime(device.createdAt)}</Row>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Signing in</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Row label="Linked">
                {device.enrolledAt ? dateTime(device.enrolledAt) : 'Not yet'}
              </Row>
              <Row label="Fingerprint sign-in">
                {device.biometricLogin ? 'On' : 'Off'}
              </Row>
              <Row label="Last seen">
                {device.lastSeenAt ? (
                  <span title={dateTime(device.lastSeenAt)}>
                    {timeAgo(device.lastSeenAt)}
                  </span>
                ) : (
                  'Never'
                )}
              </Row>
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/**
 * A new setup code: after the app is reinstalled, to hand the device to
 * another Admin, or to bring a deactivated one back. The device is unlinked
 * and signed out until the code is entered on it. Shows the code once.
 */
function SetupCodeDialog({ device }: { device: Device }) {
  const active = device.status === 'ACTIVE';
  const [open, setOpen] = useState(false);
  const staff = useActiveStaff();
  const newCode = useNewSetupCode(device.id);
  const [agentId, setAgentId] = useState('');
  const current = staff.data?.some((s) => s.id === device.agent.id)
    ? device.agent.id
    : '';
  const chosen = agentId || current;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (newCode.isPending) return;
        setOpen(next);
        // Forget the code once the dialog closes.
        if (!next) {
          newCode.reset();
          setAgentId('');
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant={active ? 'outline' : 'default'}>
          {active ? <KeyRound aria-hidden /> : <RotateCcw aria-hidden />}
          {active ? 'New setup code' : 'Bring back'}
        </Button>
      </DialogTrigger>
      <DialogContent>
        {newCode.data ? (
          <>
            <DialogHeader>
              <DialogTitle>New setup code</DialogTitle>
              <DialogDescription>
                For {deviceName(newCode.data)}, used by{' '}
                {newCode.data.agent.fullName}.
              </DialogDescription>
            </DialogHeader>
            <SetupCode device={newCode.data} />
            <DialogFooter>
              <Button
                onClick={() => {
                  setOpen(false);
                  newCode.reset();
                  setAgentId('');
                }}
              >
                Done
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!chosen) return;
              newCode.mutate(chosen === device.agent.id ? undefined : chosen);
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {active
                  ? `New setup code for ${deviceName(device)}?`
                  : `Bring ${deviceName(device)} back?`}
              </DialogTitle>
              <DialogDescription>
                {active
                  ? 'Use this when the app was reinstalled, or to hand the device to another Admin. It is unlinked and signed out now, until the new code is entered on it.'
                  : 'It becomes active again, but stays unlinked until the new setup code is entered on it.'}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="setup-agent">Who will use it</Label>
              {staff.isPending && <Skeleton className="h-9 w-full" />}
              {staff.isError && <LoadError error={staff.error} />}
              {staff.data && (
                <StaffSelect
                  id="setup-agent"
                  className="w-full"
                  staff={staff.data}
                  value={chosen}
                  onChange={(e) => setAgentId(e.target.value)}
                >
                  {!current && <option value="">Choose an Admin</option>}
                </StaffSelect>
              )}
              {!current && staff.data && (
                <p className="text-xs text-muted-foreground">
                  {device.agent.fullName} is no longer active, so choose who
                  will use it now.
                </p>
              )}
            </div>
            {newCode.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {errorMessage(newCode.error)}
                </AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={newCode.isPending || !chosen}>
                {newCode.isPending ? 'Getting a code…' : 'Get a setup code'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
