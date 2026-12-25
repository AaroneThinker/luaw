import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, KeyRound, LockOpen, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ReasonDialog } from '@/components/reason-dialog';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { errorMessage } from '@/lib/api';
import { dateTime, timeAgo } from '@/lib/dates';
import {
  adminSchema,
  toAdminDetails,
  type AdminOutput,
  type AdminValues,
} from './admin-form';
import { AdminFields } from './AdminFields';
import {
  ROLE_LABELS,
  useResetPassword,
  useSetStatus,
  useStaffMember,
  useUnlock,
  useUpdateAdmin,
  type AdminDetails,
  type StaffMember,
} from './api';
import { LockedBadge, StaffStatusBadge } from './StaffBadges';
import { TemporaryPassword } from './TemporaryPassword';

export function StaffMemberPage() {
  const { id } = useParams<{ id: string }>();
  const member = useStaffMember(id!);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        to="/admin/users"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Staff
      </Link>
      {member.isPending && <ListSkeleton rows={6} />}
      {member.isError && <LoadError error={member.error} />}
      {member.data && <MemberDetails member={member.data} />}
    </div>
  );
}

function MemberDetails({ member }: { member: StaffMember }) {
  const isAdmin = member.role === 'ADMIN';
  const changeable = isAdmin && member.status !== 'DEACTIVATED';

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {member.fullName}
          </h1>
          <p className="text-sm text-muted-foreground">
            {ROLE_LABELS[member.role]}
            {member.username && ` · ${member.username}`}
          </p>
        </div>
        <div className="flex gap-1">
          <StaffStatusBadge status={member.status} />
          {member.locked && <LockedBadge />}
        </div>
      </div>
      <div className="-mt-3 flex flex-wrap gap-4 text-sm">
        <Link
          to={`/admin/audit-log?actor=${member.id}`}
          className="text-muted-foreground underline hover:text-foreground"
        >
          What they did
        </Link>
        <Link
          to={`/admin/audit-log?entityType=user&entityId=${member.id}`}
          className="text-muted-foreground underline hover:text-foreground"
        >
          History of this account
        </Link>
      </div>

      {member.status !== 'ACTIVE' && member.statusReason && (
        <Alert>
          <AlertDescription>
            {member.status === 'SUSPENDED' ? 'Suspended' : 'Deactivated'}:{' '}
            {member.statusReason}
          </AlertDescription>
        </Alert>
      )}

      {!isAdmin && (
        <Alert>
          <AlertDescription>
            Super Admin accounts can&apos;t be changed here.
          </AlertDescription>
        </Alert>
      )}
      {isAdmin && member.status === 'DEACTIVATED' && (
        <Alert>
          <AlertDescription>
            This Admin is deactivated for good. They can&apos;t sign in, and
            their devices are deactivated. Their records stay.
          </AlertDescription>
        </Alert>
      )}

      {changeable && <ActionsCard member={member} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <DetailsCard member={member} />
        <SignInCard member={member} />
      </div>
      {isAdmin && <CashCard member={member} />}
      <DevicesCard member={member} />
    </>
  );
}

/** What the Super Admin can do to an Admin who isn't deactivated. */
function ActionsCard({ member }: { member: StaffMember }) {
  const suspend = useSetStatus(member.id, 'suspend');
  const reactivate = useSetStatus(member.id, 'reactivate');
  const deactivate = useSetStatus(member.id, 'deactivate');
  const unlock = useUnlock(member.id);
  const holding = member.cashInHand.filter((c) => Number(c.cashInHand) !== 0);
  const failed = reactivate.error ?? unlock.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Manage this Admin</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {failed && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(failed)}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <EditDialog member={member} />
          <ResetPasswordDialog member={member} />
          {member.locked && (
            <Button
              variant="outline"
              disabled={unlock.isPending}
              onClick={() =>
                unlock.mutate(undefined, {
                  onSuccess: () =>
                    toast.success(`${member.fullName} can sign in again.`),
                })
              }
            >
              <LockOpen aria-hidden />
              {unlock.isPending ? 'Unlocking…' : 'Unlock'}
            </Button>
          )}
          {member.status === 'SUSPENDED' && (
            <Button
              disabled={reactivate.isPending}
              onClick={() =>
                reactivate.mutate(undefined, {
                  onSuccess: () =>
                    toast.success(`${member.fullName} is active again.`),
                })
              }
            >
              {reactivate.isPending ? 'Reactivating…' : 'Reactivate'}
            </Button>
          )}
          {member.status === 'ACTIVE' && (
            <ReasonDialog
              trigger="Suspend"
              title={`Suspend ${member.fullName}?`}
              description="They are signed out at once and can't sign in until you reactivate them. Your reason is kept with the account and in the audit log."
              confirmLabel="Suspend"
              pendingLabel="Suspending…"
              placeholder="For example: under investigation for a cash shortage"
              onConfirm={async (reason) => {
                await suspend.mutateAsync(reason);
                toast.success(`${member.fullName} is suspended.`);
              }}
            />
          )}
          <ReasonDialog
            trigger="Deactivate"
            title={`Deactivate ${member.fullName}?`}
            description={
              <>
                This is for good: they can never sign in again, and their
                devices are deactivated too. Their records stay.
                {holding.length > 0 && (
                  <span className="mt-2 block font-medium text-destructive">
                    They still hold{' '}
                    {holding
                      .map((c) => `${c.currency} ${c.cashInHandFormatted}`)
                      .join(', ')}
                    . Record the handover on the Cash page first.
                  </span>
                )}
              </>
            }
            confirmLabel="Deactivate for good"
            pendingLabel="Deactivating…"
            placeholder="For example: left the organisation"
            onConfirm={async (reason) => {
              await deactivate.mutateAsync(reason);
              toast.success(`${member.fullName} is deactivated.`);
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/** Change an Admin's name, username, phone or email. Only changes are sent. */
function EditDialog({ member }: { member: StaffMember }) {
  const [open, setOpen] = useState(false);
  const update = useUpdateAdmin(member.id);
  const current: AdminValues = {
    fullName: member.fullName,
    username: member.username ?? '',
    phone: member.phone,
    email: member.email ?? '',
  };
  // The API can change an email but not remove one.
  const schema = member.email
    ? adminSchema.refine((v) => v.email !== '', {
        path: ['email'],
        message: "An email can't be removed, only changed",
      })
    : adminSchema;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdminValues, unknown, AdminOutput>({
    resolver: zodResolver(schema),
    defaultValues: current,
  });

  const onSubmit = handleSubmit(async (values) => {
    const next = toAdminDetails(values);
    const body: Partial<AdminDetails> = {};
    if (next.fullName !== member.fullName) body.fullName = next.fullName;
    if (next.username !== member.username) body.username = next.username;
    if (next.phone !== member.phone) body.phone = next.phone;
    if (next.email && next.email !== member.email) body.email = next.email;
    try {
      if (Object.keys(body).length > 0) {
        await update.mutateAsync(body);
        toast.success('Details saved.');
      }
      setOpen(false);
    } catch {
      // Shown from update.error below.
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        setOpen(next);
        // Start from their latest details each time.
        if (next) {
          reset(current);
          update.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <Pencil aria-hidden />
          Edit details
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Edit {member.fullName}&apos;s details</DialogTitle>
            <DialogDescription>
              A new phone number has to be confirmed again.
            </DialogDescription>
          </DialogHeader>
          <AdminFields register={register} errors={errors} />
          {update.isError && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(update.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Save details'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Asks first, then shows the new temporary password once. Their old
 * password stops working, a lockout is lifted and they are signed out.
 */
function ResetPasswordDialog({ member }: { member: StaffMember }) {
  const [open, setOpen] = useState(false);
  const resetPassword = useResetPassword(member.id);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (resetPassword.isPending) return;
        setOpen(next);
        // Forget the password once the dialog closes.
        if (!next) resetPassword.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <KeyRound aria-hidden />
          Reset password
        </Button>
      </DialogTrigger>
      <DialogContent>
        {resetPassword.data ? (
          <>
            <DialogHeader>
              <DialogTitle>New temporary password</DialogTitle>
              <DialogDescription>
                {member.fullName} signs in as {member.username} with this.
              </DialogDescription>
            </DialogHeader>
            <TemporaryPassword
              name={member.fullName}
              password={resetPassword.data.temporaryPassword}
            />
            <DialogFooter>
              <Button
                onClick={() => {
                  setOpen(false);
                  resetPassword.reset();
                }}
              >
                Done
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                Reset {member.fullName}&apos;s password?
              </DialogTitle>
              <DialogDescription>
                Their current password stops working and they are signed out
                everywhere. You get a temporary password to give them; they
                choose their own when they next sign in.
              </DialogDescription>
            </DialogHeader>
            {resetPassword.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {errorMessage(resetPassword.error)}
                </AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button
                disabled={resetPassword.isPending}
                onClick={() => resetPassword.mutate()}
              >
                {resetPassword.isPending ? 'Resetting…' : 'Reset password'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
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

function DetailsCard({ member }: { member: StaffMember }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          <Row label="Username">{member.username ?? '—'}</Row>
          <Row label="Phone">{member.phone}</Row>
          <Row label="Email">{member.email ?? '—'}</Row>
          <Row label="Role">{ROLE_LABELS[member.role]}</Row>
          <Row label="Added">
            {dateTime(member.createdAt)}
            {member.createdBy && (
              <span className="block text-xs text-muted-foreground">
                by {member.createdBy.fullName}
              </span>
            )}
          </Row>
        </dl>
      </CardContent>
    </Card>
  );
}

function SignInCard({ member }: { member: StaffMember }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Signing in</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          <Row label="Last signed in">
            {member.lastLoginAt ? (
              <span title={dateTime(member.lastLoginAt)}>
                {timeAgo(member.lastLoginAt)}
              </span>
            ) : (
              'Never'
            )}
          </Row>
          <Row label="Password">
            {member.mustChangePassword
              ? 'Temporary, not changed yet'
              : member.passwordChangedAt
                ? `Changed ${dateTime(member.passwordChangedAt)}`
                : 'Set'}
          </Row>
          <Row label="Lockout">
            {member.locked && member.lockedUntil
              ? `Until ${dateTime(member.lockedUntil)}`
              : 'None'}
          </Row>
        </dl>
      </CardContent>
    </Card>
  );
}

function CashCard({ member }: { member: StaffMember }) {
  const holding = member.cashInHand.filter((c) => Number(c.cashInHand) !== 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cash in hand</CardTitle>
        <CardDescription>
          Collected cash not yet handed over.{' '}
          <Link
            to={`/admin/collections?agent=${member.id}`}
            className="underline hover:text-foreground"
          >
            See their collections
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent>
        {holding.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            They hold no collected cash.
          </p>
        ) : (
          <dl className="divide-y">
            {holding.map((c) => (
              <Row key={c.currency} label={c.currency}>
                <span className="font-medium tabular-nums">
                  {c.cashInHandFormatted}
                </span>
              </Row>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

const DEVICE_TYPES = { PHONE: 'Phone', POS_TERMINAL: 'POS terminal' };

function DevicesCard({ member }: { member: StaffMember }) {
  const canAdd = member.status === 'ACTIVE';
  return (
    <Card>
      <CardHeader>
        <CardTitle>Devices</CardTitle>
        <CardDescription>
          The phones and terminals they collect with.{' '}
          <Link
            to={`/admin/devices?agent=${member.id}`}
            className="underline hover:text-foreground"
          >
            See them on the Devices page
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {member.devices.length === 0 ? (
          <p className="text-sm text-muted-foreground">No devices yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Device</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Serial no.</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last seen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {member.devices.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <Link
                      to={`/admin/devices/${d.id}`}
                      className="font-medium hover:underline"
                    >
                      {d.label ?? d.serialNumber ?? 'Unnamed'}
                    </Link>
                  </TableCell>
                  <TableCell>{DEVICE_TYPES[d.type]}</TableCell>
                  <TableCell>{d.serialNumber ?? '—'}</TableCell>
                  <TableCell>
                    {d.status === 'ACTIVE' ? 'Active' : 'Deactivated'}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {d.lastSeenAt ? timeAgo(d.lastSeenAt) : 'Never'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {canAdd && (
          <Button variant="outline" size="sm" asChild>
            <Link to={`/admin/devices/new?agent=${member.id}`}>
              Register a device for them
            </Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
