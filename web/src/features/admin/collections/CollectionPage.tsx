import { ArrowLeft, MapPin } from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
import { useMe } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/dates';
import {
  useApproveCollection,
  useCollection,
  useRejectCollection,
  sentLater,
  type Collection,
} from './api';
import { ReverseDialog } from '@/features/admin/reversals/ReverseDialog';
import { CollectionStatusBadge } from './CollectionStatusBadge';

export function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const collection = useCollection(id!);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to="/admin/collections"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Collections
      </Link>
      {collection.isPending && <ListSkeleton rows={6} />}
      {collection.isError && <LoadError error={collection.error} />}
      {collection.data && <Receipt c={collection.data} />}
    </div>
  );
}

function Receipt({ c }: { c: Collection }) {
  const me = useMe().data!;
  const reversed = c.reversal?.status === 'APPROVED';

  return (
    <>
      {c.status === 'PENDING' &&
        (me.role === 'SUPER_ADMIN' ? (
          <ReviewCard c={c} />
        ) : (
          <Alert className="print:hidden">
            <AlertDescription>
              {c.note ?? 'This collection is above the limits.'} It isn&apos;t
              in the saver&apos;s balance until the Super Admin approves it.
            </AlertDescription>
          </Alert>
        ))}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div className="space-y-1.5">
            <CardDescription>Collection receipt</CardDescription>
            <CardTitle className="text-xl">
              <h1>{c.receiptNumber ?? 'No receipt number'}</h1>
            </CardTitle>
          </div>
          <CollectionStatusBadge status={c.status} reversed={reversed} />
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="text-sm text-muted-foreground">Amount received</p>
            <p className="text-3xl font-semibold tracking-tight tabular-nums">
              {c.currency} {c.amountFormatted}
            </p>
          </div>
          <Separator />
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Saver">
              <Link
                to={`/admin/savers/${c.saver.id}`}
                className="hover:underline print:no-underline"
              >
                {c.saver.fullName}
              </Link>
              {c.saver.customerNumber && (
                <span className="block text-muted-foreground">
                  {c.saver.customerNumber}
                </span>
              )}
            </Item>
            <Item label="Account">{c.accountNumber}</Item>
            <Item label="Balance on the receipt">
              {c.currency} {c.balanceAfterFormatted}
            </Item>
            <Item label="Collected">{dateTime(c.collectedAt)}</Item>
            <Item label="Collected by">{c.agent.fullName}</Item>
            {sentLater(c.collectedAt, c.syncedAt) && (
              <Item label="Sent later, from offline">
                {dateTime(c.syncedAt!)}
              </Item>
            )}
            {c.latitude && c.longitude && (
              <Item label="Place">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=17/${c.latitude}/${c.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline print:no-underline"
                >
                  <MapPin className="size-3.5" aria-hidden />
                  {c.latitude}, {c.longitude}
                  <span className="sr-only">(opens a map)</span>
                </a>
              </Item>
            )}
            {c.status === 'PENDING' && c.note && (
              <Item label="Why it waits">{c.note}</Item>
            )}
            {c.rejectionReason && (
              <Item label="Why it was rejected">{c.rejectionReason}</Item>
            )}
          </dl>
          {c.reversal && (
            <Alert>
              <AlertDescription>
                <span>
                  {c.reversal.status === 'PENDING'
                    ? 'A reversal is waiting for the Super Admin: '
                    : 'Reversed, so this collection no longer counts: '}
                </span>
                <Link
                  to={`/admin/reversals/${c.reversal.id}`}
                  className="underline"
                >
                  {c.reversal.receiptNumber}
                </Link>
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* No "Print receipt": printing is paused, receipts go to the saver
          by SMS, push and in-app message. */}
      <div className="flex flex-wrap gap-2 print:hidden">
        {c.status === 'APPROVED' &&
          !c.reversal &&
          c.receiptNumber &&
          (me.role === 'SUPER_ADMIN' || c.agent.id === me.id) && (
            <ReverseDialog
              receiptNumber={c.receiptNumber}
              trigger="Reverse this collection"
            />
          )}
      </div>
    </>
  );
}

/** Super Admin: a collection held above the limits. */
function ReviewCard({ c }: { c: Collection }) {
  const approve = useApproveCollection(c.id);
  const reject = useRejectCollection(c.id);

  return (
    <Card className="border-amber-300 print:hidden dark:border-amber-500/40">
      <CardHeader>
        <CardTitle>Approve or reject</CardTitle>
        <CardDescription>
          {c.note ?? 'This collection is above the limits.'} It isn&apos;t in{' '}
          {c.saver.fullName}&apos;s balance until you approve it. Either way,
          the saver gets an SMS.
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
                  toast.success(
                    'Approved. It counts in the balance and the saver was told.',
                  ),
              })
            }
          >
            {approve.isPending ? 'Approvingâ€¦' : 'Approve collection'}
          </Button>
          <ReasonDialog
            trigger="Reject"
            title="Reject this collection?"
            description={`${c.currency} ${c.amountFormatted} from ${c.saver.fullName}, collected by ${c.agent.fullName}. It never counts, and the saver gets your reason by SMS.`}
            confirmLabel="Reject collection"
            pendingLabel="Rejectingâ€¦"
            placeholder="For example: the amount was entered wrongly"
            tooShort="Say why, so the saver knows (at least 3 characters)."
            onConfirm={async (reason) => {
              await reject.mutateAsync(reason);
              toast.success('Rejected. The saver was told why by SMS.');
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
