import { ArrowLeft } from 'lucide-react';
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
import { useMe } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/dates';
import {
  useApproveReversal,
  useRejectReversal,
  useReversal,
  type Reversal,
} from './api';
import { ReversalStatusBadge } from './ReversalStatusBadge';

export function ReversalPage() {
  const { id } = useParams<{ id: string }>();
  const reversal = useReversal(id!);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/admin/reversals"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Reversals
      </Link>
      {reversal.isPending && <ListSkeleton rows={6} />}
      {reversal.isError && <LoadError error={reversal.error} />}
      {reversal.data && <Details r={reversal.data} />}
    </div>
  );
}

function Details({ r }: { r: Reversal }) {
  const me = useMe().data!;
  const o = r.reverses;
  const isCollection = o?.type === 'COLLECTION';
  const originalLink = o?.collectionId
    ? `/admin/collections/${o.collectionId}`
    : o?.withdrawalId
      ? `/admin/withdrawals/${o.withdrawalId}`
      : null;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            Reversal of a {isCollection ? 'collection' : 'payout'} for{' '}
            {r.saver.fullName}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight tabular-nums">
            {r.currency} {r.amountFormatted}
          </h1>
          <p className="font-mono text-sm text-muted-foreground">
            {r.receiptNumber}
          </p>
        </div>
        <ReversalStatusBadge status={r.status} />
      </div>

      {r.status === 'PENDING' && me.role === 'SUPER_ADMIN' && (
        <DecideCard r={r} isCollection={isCollection} />
      )}
      {r.status === 'PENDING' && me.role !== 'SUPER_ADMIN' && (
        <Alert>
          <AlertDescription>
            Waiting for the Super Admin. Nothing changes until they approve it.
            {isCollection &&
              ' Meanwhile the amount is held back from what the saver can withdraw.'}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Cancels">
              {o?.receiptNumber && originalLink ? (
                <Link to={originalLink} className="hover:underline">
                  {o.receiptNumber}
                </Link>
              ) : (
                (o?.receiptNumber ?? '—')
              )}
              {o && (
                <span className="block text-muted-foreground">
                  {isCollection ? 'Collection' : 'Payout'} of {r.currency}{' '}
                  {o.amountFormatted}, {dateTime(o.occurredAt)}
                </span>
              )}
            </Item>
            <Item label="Saver">
              <Link
                to={`/admin/savers/${r.saver.id}`}
                className="hover:underline"
              >
                {r.saver.fullName}
              </Link>
              {r.saver.customerNumber && (
                <span className="block text-muted-foreground">
                  {r.saver.customerNumber}
                </span>
              )}
            </Item>
            <Item label="What went wrong">{r.reason ?? '—'}</Item>
            <Item label="Asked">
              {dateTime(r.requestedAt)}
              {r.requestedBy?.fullName && (
                <span className="block text-muted-foreground">
                  by {r.requestedBy.fullName}
                </span>
              )}
            </Item>
            {r.reviewedAt && (
              <Item
                label={r.status === 'REJECTED' ? 'Not approved' : 'Approved'}
              >
                {dateTime(r.reviewedAt)}
                {r.reviewedBy?.fullName && (
                  <span className="block text-muted-foreground">
                    by {r.reviewedBy.fullName}
                  </span>
                )}
              </Item>
            )}
            {r.reviewNote && <Item label="Why not">{r.reviewNote}</Item>}
            {r.effectiveAt && (
              <Item label="Balance changed">{dateTime(r.effectiveAt)}</Item>
            )}
          </dl>
        </CardContent>
      </Card>
    </>
  );
}

function DecideCard({
  r,
  isCollection,
}: {
  r: Reversal;
  isCollection: boolean;
}) {
  const approve = useApproveReversal(r.id);
  const reject = useRejectReversal(r.id);
  const asker = r.requestedBy?.fullName ?? 'The Admin';

  return (
    <Card className="border-amber-300 dark:border-amber-500/40">
      <CardHeader>
        <CardTitle>Approve or reject</CardTitle>
        <CardDescription>
          Approving {isCollection ? 'takes' : 'puts'} {r.currency}{' '}
          {r.amountFormatted} {isCollection ? 'off' : 'back on'}{' '}
          {r.saver.fullName}&apos;s balance
          {isCollection ? ` and off ${asker}'s cash in hand` : ''}, and tells
          the saver by SMS. Either way, {asker} is told.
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
                  toast.success('Reversed. The saver and the Admin were told.'),
              })
            }
          >
            {approve.isPending ? 'Approving…' : 'Approve reversal'}
          </Button>
          <ReasonDialog
            trigger="Reject"
            title="Reject this reversal?"
            description={`The original receipt stands. ${asker} sees your reason and can ask again.`}
            confirmLabel="Reject reversal"
            pendingLabel="Rejecting…"
            placeholder="For example: the saver confirmed the payment was made"
            onConfirm={async (reason) => {
              await reject.mutateAsync(reason);
              toast.success('Rejected. The Admin was told why.');
            }}
          />
        </div>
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
