import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useMe } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';
import { clockTime, dateTime } from '@/lib/dates';
import {
  useApprove,
  usePayOut,
  useReject,
  useSendPayoutCode,
  useWithdrawal,
  type Withdrawal,
} from './api';
import { StatusBadge } from './StatusBadge';

export function WithdrawalPage() {
  const { id } = useParams<{ id: string }>();
  const withdrawal = useWithdrawal(id!);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        to="/admin/withdrawals"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Withdrawals
      </Link>
      {withdrawal.isPending && <ListSkeleton rows={6} />}
      {withdrawal.isError && <LoadError error={withdrawal.error} />}
      {withdrawal.data && <Details w={withdrawal.data} />}
    </div>
  );
}

function Details({ w }: { w: Withdrawal }) {
  const me = useMe().data!;
  const open = w.status === 'PENDING' || w.status === 'APPROVED';
  const askedByMe = w.requestedBy?.id === me.id;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            Withdrawal for {w.saver.fullName}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight tabular-nums">
            {w.currency} {w.amountFormatted}
          </h1>
        </div>
        <StatusBadge status={w.status} />
      </div>

      {open &&
        (askedByMe ? (
          <Card>
            <CardHeader>
              <CardTitle>You asked for this one</CardTitle>
              <CardDescription>
                You asked for this withdrawal for the saver, so someone else
                must approve it and pay it out. You can still reject it to call
                it off.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <RejectButton w={w} />
            </CardContent>
          </Card>
        ) : (
          <>
            {w.status === 'PENDING' && <ApproveCard w={w} />}
            <PayoutCard w={w} superAdmin={me.role === 'SUPER_ADMIN'} />
          </>
        ))}

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Saver">
              {w.saver.fullName}
              {w.saver.customerNumber && (
                <span className="block text-muted-foreground">
                  {w.saver.customerNumber}
                </span>
              )}
            </Item>
            <Item label="Phone">{w.saver.phone}</Item>
            <Item label="Account">{w.accountNumber}</Item>
            <Item label="Asked">
              {dateTime(w.createdAt)}
              <span className="block text-muted-foreground">
                {w.requestedBy
                  ? `by ${w.requestedBy.fullName}, for the saver`
                  : 'by the saver, in the app'}
              </span>
            </Item>
            {w.note && <Item label="Saver's note">{w.note}</Item>}
            {w.reviewedBy && w.reviewedAt && (
              <Item label={w.status === 'REJECTED' ? 'Rejected' : 'Approved'}>
                {dateTime(w.reviewedAt)}
                <span className="block text-muted-foreground">
                  by {w.reviewedBy.fullName}
                </span>
              </Item>
            )}
            {w.rejectionReason && (
              <Item label="Reason">{w.rejectionReason}</Item>
            )}
            {w.cancelledAt && (
              <Item label="Cancelled by the saver">
                {dateTime(w.cancelledAt)}
              </Item>
            )}
          </dl>
        </CardContent>
      </Card>

      {w.payout && <PayoutDetails w={w} payout={w.payout} />}
    </>
  );
}

function PayoutDetails({
  w,
  payout,
}: {
  w: Withdrawal;
  payout: NonNullable<Withdrawal['payout']>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payout</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Item label="Receipt number">{payout.receiptNumber ?? '—'}</Item>
          {payout.paidOutAt && (
            <Item label="Paid out">
              {dateTime(payout.paidOutAt)}
              {payout.paidOutBy && (
                <span className="block text-muted-foreground">
                  by {payout.paidOutBy.fullName}
                </span>
              )}
            </Item>
          )}
          {payout.balanceAfterFormatted && (
            <Item label="Balance after">
              {w.currency} {payout.balanceAfterFormatted}
            </Item>
          )}
          <Item label="Saver's code">
            {payout.confirmedWithCode ? 'Given by the saver' : 'Not used'}
          </Item>
          {payout.codeSkippedReason && (
            <Item label="Why without the code">{payout.codeSkippedReason}</Item>
          )}
        </dl>
        {payout.reversal && (
          <Alert>
            <AlertDescription>
              {payout.reversal.status === 'PENDING'
                ? `A reversal (${payout.reversal.receiptNumber}) is waiting for the Super Admin.`
                : `Reversed: ${payout.reversal.receiptNumber}.`}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function ApproveCard({ w }: { w: Withdrawal }) {
  const approve = useApprove(w.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Approve or reject</CardTitle>
        <CardDescription>
          Approving tells the saver in the app that they can come for the cash.
          If they are at the counter now, you can pay it out straight away
          below; that approves it too.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {approve.isError && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(approve.error)}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={approve.isPending}
            onClick={() =>
              approve.mutate(undefined, {
                onSuccess: () =>
                  toast.success('Approved. The saver was told in the app.'),
              })
            }
          >
            {approve.isPending ? 'Approving…' : 'Approve'}
          </Button>
          <RejectButton w={w} />
        </div>
      </CardContent>
    </Card>
  );
}

const REASON_MIN = 3;
const REASON_MAX = 255;

function RejectButton({ w }: { w: Withdrawal }) {
  const reject = useReject(w.id);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const trimmed = reason.trim();
  const invalid =
    trimmed.length < REASON_MIN
      ? 'Say why, so the saver knows (at least 3 characters).'
      : trimmed.length > REASON_MAX
        ? `Keep it under ${REASON_MAX} characters.`
        : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setReason('');
          setTried(false);
          reject.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="destructive">Reject</Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (invalid) return;
            reject.mutate(trimmed, {
              onSuccess: () => {
                setOpen(false);
                toast.success('Rejected. The saver can see why in the app.');
              },
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Reject this withdrawal?</DialogTitle>
            <DialogDescription>
              {w.currency} {w.amountFormatted} for {w.saver.fullName}. The saver
              sees your reason in the app.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reject-reason">Reason</Label>
            <Textarea
              id="reject-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={REASON_MAX}
              aria-invalid={tried && !!invalid}
              aria-describedby={tried && invalid ? 'reject-error' : undefined}
              placeholder="For example: please come to the office with your ID"
            />
            {tried && invalid && (
              <p id="reject-error" className="text-sm text-destructive">
                {invalid}
              </p>
            )}
          </div>
          {reject.isError && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(reject.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              type="submit"
              variant="destructive"
              disabled={reject.isPending}
            >
              {reject.isPending ? 'Rejecting…' : 'Reject withdrawal'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const SKIP_MIN = 10;

/**
 * Paying out at the counter: text the saver a code, hand over the cash,
 * then record it with the code they read out. Only the Super Admin can go
 * without the code, giving a reason.
 */
function PayoutCard({ w, superAdmin }: { w: Withdrawal; superAdmin: boolean }) {
  const sendCode = useSendPayoutCode(w.id);
  const payOut = usePayOut(w.id);
  const [code, setCode] = useState('');
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);

  const codeInvalid = /^\d{6}$/.test(code)
    ? null
    : 'Enter the 6 digits the saver reads out.';
  const reasonInvalid =
    reason.trim().length < SKIP_MIN
      ? 'Say why you are paying without the code (at least 10 characters).'
      : null;
  const invalid = skipping ? reasonInvalid : codeInvalid;

  const paid = (receipt: string | null) =>
    toast.success(receipt ? `Paid out. Receipt ${receipt}.` : 'Paid out.');

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pay out at the counter</CardTitle>
        <CardDescription>
          Do this only when the saver is here for the cash.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Send a code to the saver&apos;s phone.</li>
          <li>
            Count out{' '}
            <strong className="tabular-nums">
              {w.currency} {w.amountFormatted}
            </strong>{' '}
            from the office cash and hand it over.
          </li>
          <li>Ask the saver for the code and record the payout.</li>
        </ol>

        {!skipping && (
          <div className="space-y-2">
            <Button
              variant="outline"
              disabled={sendCode.isPending}
              onClick={() => sendCode.mutate()}
            >
              {sendCode.isPending
                ? 'Sending…'
                : sendCode.data
                  ? 'Send a new code'
                  : "Send code to saver's phone"}
            </Button>
            {sendCode.data && (
              <p className="text-sm text-muted-foreground" role="status">
                Code sent to {sendCode.data.sentTo}. It works until{' '}
                {clockTime(sendCode.data.expiresAt)}.
              </p>
            )}
            {sendCode.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {errorMessage(sendCode.error)}
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (invalid) return;
            payOut.mutate(
              skipping ? { skipCodeReason: reason.trim() } : { code },
              { onSuccess: (done) => paid(done.payout?.receiptNumber ?? null) },
            );
          }}
        >
          {skipping ? (
            <div className="space-y-2">
              <Label htmlFor="skip-reason">
                Why are you paying without the code?
              </Label>
              <Textarea
                id="skip-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={255}
                aria-invalid={tried && !!reasonInvalid}
                aria-describedby={
                  tried && reasonInvalid ? 'skip-error' : undefined
                }
                placeholder="For example: saver lost their phone; checked their national ID"
              />
              {tried && reasonInvalid && (
                <p id="skip-error" className="text-sm text-destructive">
                  {reasonInvalid}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                This is kept in the audit log.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="payout-code">Code from the saver</Label>
              <Input
                id="payout-code"
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                inputMode="numeric"
                autoComplete="off"
                className="max-w-40 font-mono tracking-widest"
                aria-invalid={tried && !!codeInvalid}
                aria-describedby={
                  tried && codeInvalid ? 'code-error' : undefined
                }
              />
              {tried && codeInvalid && (
                <p id="code-error" className="text-sm text-destructive">
                  {codeInvalid}
                </p>
              )}
            </div>
          )}

          {payOut.isError && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(payOut.error)}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={payOut.isPending}>
              {payOut.isPending
                ? 'Recording…'
                : `Record payout of ${w.currency} ${w.amountFormatted}`}
            </Button>
            {superAdmin && (
              <Button
                type="button"
                variant="link"
                onClick={() => {
                  setSkipping(!skipping);
                  setTried(false);
                  payOut.reset();
                }}
              >
                {skipping ? 'Use the code instead' : 'Pay without the code'}
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Item({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}
