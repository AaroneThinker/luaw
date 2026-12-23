import { CardsSkeleton, LoadError } from '@/components/states';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useCashInHand, type CashRow } from './api';
import { HandoverDialog } from './HandoverDialog';

const isZero = (amount: string) => Number(amount) === 0;

export function CashInHandTab({ isSuper }: { isSuper: boolean }) {
  const cash = useCashInHand();
  if (cash.isPending) return <CardsSkeleton />;
  if (cash.isError) return <LoadError error={cash.error} />;
  const rows = cash.data;

  return (
    <div className="space-y-4">
      {!isSuper && (
        <div className="flex justify-end">
          <HandoverDialog held={rows.filter((r) => !isZero(r.cashInHand))} />
        </div>
      )}
      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {isSuper
              ? 'No Admin holds collected cash.'
              : 'You hold no collected cash.'}
          </CardContent>
        </Card>
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                {isSuper && <TableHead>Admin</TableHead>}
                <TableHead>Currency</TableHead>
                <TableHead className="text-right">Collected</TableHead>
                <TableHead className="text-right">Reversed</TableHead>
                <TableHead className="text-right">Handed over</TableHead>
                <TableHead className="text-right">Not yet confirmed</TableHead>
                <TableHead className="text-right">Cash in hand</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <Row
                  key={`${r.agent.id}-${r.currency}`}
                  r={r}
                  isSuper={isSuper}
                />
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">
        Cash in hand = collected − reversed − handed over. Handovers count as
        soon as they are made; a flagged one counts as still held.
      </p>
    </div>
  );
}

function Row({ r, isSuper }: { r: CashRow; isSuper: boolean }) {
  const money = (amount: string) => `${r.currency} ${amount}`;
  return (
    <TableRow>
      {isSuper && (
        <TableCell className="font-medium">{r.agent.fullName ?? '—'}</TableCell>
      )}
      <TableCell>{r.currency}</TableCell>
      <TableCell className="text-right tabular-nums">
        {money(r.collectedFormatted)}
      </TableCell>
      <TableCell className="text-right tabular-nums text-muted-foreground">
        {isZero(r.collectionsReversed)
          ? '—'
          : money(r.collectionsReversedFormatted)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {money(r.handedOverFormatted)}
      </TableCell>
      <TableCell className="text-right tabular-nums text-muted-foreground">
        {isZero(r.awaitingConfirmation)
          ? '—'
          : money(r.awaitingConfirmationFormatted)}
      </TableCell>
      <TableCell className="text-right font-semibold tabular-nums">
        {money(r.cashInHandFormatted)}
      </TableCell>
    </TableRow>
  );
}
