import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { StatusBadge } from '@/features/admin/withdrawals/StatusBadge';
import { errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/dates';
import {
  useCancelMyWithdrawal,
  useMyWithdrawals,
  type MyWithdrawal,
} from '../api';

/** What happens next, for each state. */
function nextStep(w: MyWithdrawal): string | null {
  switch (w.status) {
    case 'PENDING':
      return 'Waiting for the office to approve it.';
    case 'APPROVED':
      return 'Approved. Collect the cash at the office: staff send a code to your phone, and you give it to them when they hand you the money.';
    case 'PAID':
      return w.payout?.receiptNumber
        ? `Paid out${w.payout.paidOutAt ? ` ${dateTime(w.payout.paidOutAt)}` : ''}. Receipt ${w.payout.receiptNumber}.`
        : 'Paid out.';
    case 'REJECTED':
      return w.rejectionReason ? `Not approved: ${w.rejectionReason}` : null;
    case 'CANCELLED':
      return 'You called it off.';
  }
}

/** The saver's withdrawal requests, newest first; open ones can be called off. */
export function MyWithdrawalsPage() {
  const list = useMyWithdrawals();
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Withdraw</h1>
          <p className="text-sm text-muted-foreground">
            Ask here, then collect the cash at the office once it is approved.
          </p>
        </div>
        <Button asChild>
          <Link to="/my/withdrawals/new">
            <Plus aria-hidden />
            Ask to withdraw
          </Link>
        </Button>
      </div>

      {list.isPending && <ListSkeleton rows={4} />}
      {list.isError && <LoadError error={list.error} />}
      {list.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              You haven&apos;t asked to withdraw yet.
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <ul aria-label="Your requests" className="divide-y">
              {rows.map((w) => (
                <li key={w.id} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium tabular-nums">
                      {w.currency} {w.amountFormatted}
                    </span>
                    <StatusBadge status={w.status} />
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Asked {dateTime(w.createdAt)} from {w.accountNumber}
                    {w.requestedBy && ` by ${w.requestedBy.fullName} for you`}
                    {w.note && ` · “${w.note}”`}
                  </div>
                  {nextStep(w) && <p className="text-sm">{nextStep(w)}</p>}
                  {(w.status === 'PENDING' || w.status === 'APPROVED') && (
                    <CancelButton withdrawal={w} />
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ))}

      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
          >
            {list.isFetchingNextPage ? 'Loading…' : 'Show older'}
          </Button>
        </div>
      )}
    </div>
  );
}

function CancelButton({ withdrawal: w }: { withdrawal: MyWithdrawal }) {
  const [open, setOpen] = useState(false);
  const cancel = useCancelMyWithdrawal();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (cancel.isPending) return;
        setOpen(next);
        if (!next) cancel.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`Call off the request for ${w.currency} ${w.amountFormatted}`}
        >
          Call it off
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Call off your request for {w.currency} {w.amountFormatted}?
          </DialogTitle>
          <DialogDescription>
            Nothing is taken from your savings. You can ask again at any time.
          </DialogDescription>
        </DialogHeader>
        {cancel.isError && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(cancel.error)}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            disabled={cancel.isPending}
            onClick={() =>
              cancel.mutate(w.id, {
                onSuccess: () => {
                  setOpen(false);
                  toast.success('Request called off.');
                },
              })
            }
          >
            {cancel.isPending ? 'Calling off…' : 'Call it off'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
