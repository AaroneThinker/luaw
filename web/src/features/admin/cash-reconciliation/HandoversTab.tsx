import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { ReasonDialog } from '@/components/reason-dialog';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/dates';
import {
  HANDOVER_STATUS_LABELS,
  useConfirmHandover,
  useFlagHandover,
  useHandovers,
  type Handover,
  type HandoverStatus,
} from './api';

const FILTERS: { value: HandoverStatus | 'ALL'; label: string }[] = [
  { value: 'SUBMITTED', label: 'To confirm' },
  { value: 'FLAGGED', label: 'Flagged' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'ALL', label: 'All' },
];

const STYLES: Record<HandoverStatus, string> = {
  SUBMITTED:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  CONFIRMED: 'bg-primary/10 text-primary',
  FLAGGED: 'bg-destructive/10 text-destructive',
};

export function HandoversTab({ isSuper }: { isSuper: boolean }) {
  const [params, setParams] = useSearchParams();
  const filter =
    FILTERS.find((f) => f.value === params.get('status'))?.value ??
    (isSuper ? 'SUBMITTED' : 'ALL');
  const list = useHandovers(filter === 'ALL' ? undefined : filter);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const confirm = useConfirmHandover();

  return (
    <div className="space-y-4">
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.value}
            size="sm"
            variant={f.value === filter ? 'default' : 'outline'}
            aria-current={f.value === filter ? 'page' : undefined}
            onClick={() => setParams({ tab: 'handovers', status: f.value })}
          >
            {f.label}
          </Button>
        ))}
      </nav>

      {confirm.isError && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(confirm.error)}</AlertDescription>
        </Alert>
      )}
      {list.isPending && <ListSkeleton rows={4} />}
      {list.isError && <LoadError error={list.error} />}
      {list.data &&
        (rows.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {filter === 'SUBMITTED'
                ? 'No handovers are waiting to be confirmed.'
                : 'No handovers here.'}
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  {isSuper && <TableHead>Admin</TableHead>}
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>How</TableHead>
                  <TableHead>Handed over</TableHead>
                  <TableHead>Status</TableHead>
                  {isSuper && (
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((h) => (
                  <TableRow key={h.id}>
                    {isSuper && (
                      <TableCell className="font-medium">
                        {h.agent.fullName}
                      </TableCell>
                    )}
                    <TableCell className="text-right font-medium tabular-nums">
                      {h.currency} {h.amountFormatted}
                    </TableCell>
                    <TableCell>
                      <How h={h} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {dateTime(h.handedOverAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={STYLES[h.status]}>
                        {HANDOVER_STATUS_LABELS[h.status]}
                      </Badge>
                      {h.note && (
                        <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                          {h.note}
                        </div>
                      )}
                    </TableCell>
                    {isSuper && (
                      <TableCell className="text-right">
                        {h.status !== 'CONFIRMED' && (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              disabled={confirm.isPending}
                              aria-label={`Confirm ${h.currency} ${h.amountFormatted} from ${h.agent.fullName}`}
                              onClick={() =>
                                confirm.mutate(h.id, {
                                  onSuccess: () =>
                                    toast.success('Handover confirmed.'),
                                })
                              }
                            >
                              Confirm
                            </Button>
                            {h.status === 'SUBMITTED' && <FlagButton h={h} />}
                          </div>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        ))}

      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
          >
            {list.isFetchingNextPage ? 'Loading…' : 'Show more'}
          </Button>
        </div>
      )}
    </div>
  );
}

function How({ h }: { h: Handover }) {
  if (h.method === 'CASH') return <>Cash at the office</>;
  return (
    <>
      Bank deposit
      <div className="text-xs text-muted-foreground">
        {h.bankAccount
          ? `${h.bankAccount.bankName} · ${h.bankAccount.accountNumber}`
          : null}
        {h.reference && <span className="block">Slip {h.reference}</span>}
      </div>
    </>
  );
}

function FlagButton({ h }: { h: Handover }) {
  const flag = useFlagHandover();
  return (
    <ReasonDialog
      trigger="Flag"
      title="Flag this handover?"
      description={`${h.currency} ${h.amountFormatted} from ${h.agent.fullName}. Until it is sorted out the cash counts as still with them, and they are told why.`}
      confirmLabel="Flag handover"
      pendingLabel="Flagging…"
      placeholder="For example: the deposit slip shows a smaller amount"
      onConfirm={async (note) => {
        await flag.mutateAsync({ id: h.id, note });
        toast.success('Handover flagged. The Admin was told why.');
      }}
    />
  );
}
