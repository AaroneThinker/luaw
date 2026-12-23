import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/field';
import { ReasonDialog } from '@/components/reason-dialog';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { formatAmountInput, parseAmountInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  DAY_END_STATUS_LABELS,
  useDayEnd,
  useDeclareDayEnd,
  useFlagDayEnd,
  useReconcileDayEnd,
  type DayEnd,
  type DayEndRow,
  type DayEndStatus,
} from './api';

const STYLES: Record<DayEndStatus, string> = {
  NOT_SUBMITTED: 'bg-muted text-muted-foreground',
  OPEN: 'bg-muted text-muted-foreground',
  SUBMITTED:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  RECONCILED: 'bg-primary/10 text-primary',
  FLAGGED: 'bg-destructive/10 text-destructive',
};

const decimalsOf = (amount: string) => amount.split('.')[1]?.length ?? 0;

export function DayEndTab({ isSuper }: { isSuper: boolean }) {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? '';
  const day = useDayEnd(date);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="day-end-date">Day</Label>
          <Input
            id="day-end-date"
            type="date"
            className="w-44"
            value={date || day.data?.date || ''}
            onChange={(e) =>
              setParams({ tab: 'day-end', date: e.target.value })
            }
          />
        </div>
        {day.data && (
          <p className="pb-2 text-xs text-muted-foreground">
            Midnight to midnight, {day.data.timeZone.replace('_', ' ')} time.
          </p>
        )}
      </div>

      {day.isPending && <ListSkeleton rows={4} />}
      {day.isError && <LoadError error={day.error} />}
      {day.data &&
        (isSuper ? (
          <AllAdmins day={day.data} />
        ) : (
          <MyDay key={day.data.date} day={day.data} />
        ))}
    </div>
  );
}

function AllAdmins({ day }: { day: DayEnd }) {
  const reconcile = useReconcileDayEnd();
  if (day.rows.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No Admin moved or held cash on this day.
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      {reconcile.isError && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(reconcile.error)}</AlertDescription>
        </Alert>
      )}
      <DayTable
        rows={day.rows}
        showAgent
        actions={(r) =>
          r.summaryId &&
          (r.status === 'SUBMITTED' || r.status === 'FLAGGED') && (
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                disabled={reconcile.isPending}
                aria-label={`Reconcile ${r.currency} for ${r.agent.fullName}`}
                onClick={() =>
                  reconcile.mutate(r.summaryId!, {
                    onSuccess: () => toast.success('Day reconciled.'),
                  })
                }
              >
                Reconcile
              </Button>
              {r.status === 'SUBMITTED' && <FlagDayButton r={r} />}
            </div>
          )
        }
      />
      <p className="text-xs text-muted-foreground">
        Reconciling accepts the count and is final. Flagging tells the Admin
        why; they can declare again.
      </p>
    </div>
  );
}

function FlagDayButton({ r }: { r: DayEndRow }) {
  const flag = useFlagDayEnd();
  return (
    <ReasonDialog
      trigger="Flag"
      title="Flag this count?"
      description={`${r.agent.fullName ?? 'The Admin'} declared ${r.currency} ${r.declaredFormatted} against ${r.currency} ${r.expectedFormatted} expected. They are told why and can declare again.`}
      confirmLabel="Flag count"
      pendingLabel="Flagging…"
      placeholder="For example: please recount; UGX 20,000 is missing"
      onConfirm={async (note) => {
        await flag.mutateAsync({ id: r.summaryId!, note });
        toast.success('Count flagged. The Admin was told why.');
      }}
    />
  );
}

/** An Admin's own day: what the records say, and the form to declare. */
function MyDay({ day }: { day: DayEnd }) {
  const declare = useDeclareDayEnd();
  const open = day.rows.filter((r) => r.status !== 'RECONCILED');
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      day.rows.map((r) => [
        r.currency,
        r.declared ? formatAmountInput(r.declared, decimalsOf(r.expected)) : '',
      ]),
    ),
  );
  const [note, setNote] = useState(
    day.rows.find((r) => r.agentNote)?.agentNote ?? '',
  );
  const [tried, setTried] = useState(false);

  if (day.rows.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          You didn&apos;t move or hold any cash on this day, so there is nothing
          to declare.
        </CardContent>
      </Card>
    );
  }

  const parsed = open.map((r) => ({
    r,
    plain:
      (amounts[r.currency] ?? '').replace(/[,\s]/g, '') === '0'
        ? '0'
        : parseAmountInput(amounts[r.currency] ?? '', decimalsOf(r.expected)),
  }));
  const missing = parsed.filter((p) => p.plain === null);

  return (
    <div className="space-y-4">
      <DayTable rows={day.rows} />

      {open.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Declare your cash</CardTitle>
            <CardDescription>
              Count the cash you hold and enter it per currency. You can declare
              again until the Super Admin reconciles the day.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setTried(true);
                if (missing.length > 0) return;
                declare.mutate(
                  {
                    date: day.date,
                    declared: parsed.map((p) => ({
                      currencyCode: p.r.currency,
                      amount: p.plain!,
                    })),
                    ...(note.trim() ? { note: note.trim() } : {}),
                  },
                  { onSuccess: () => toast.success('Cash declared.') },
                );
              }}
            >
              <div className="grid gap-4 sm:grid-cols-3">
                {open.map((r) => {
                  const bad =
                    tried && missing.some((m) => m.r.currency === r.currency);
                  return (
                    <Field
                      key={r.currency}
                      id={`declare-${r.currency}`}
                      label={`Counted (${r.currency})`}
                      error={bad ? 'Enter the amount, or 0.' : undefined}
                    >
                      {({ id, describedBy }) => (
                        <Input
                          id={id}
                          inputMode="decimal"
                          autoComplete="off"
                          className="tabular-nums"
                          value={amounts[r.currency] ?? ''}
                          onChange={(e) =>
                            setAmounts({
                              ...amounts,
                              [r.currency]:
                                e.target.value.trim() === '0'
                                  ? '0'
                                  : formatAmountInput(
                                      e.target.value,
                                      decimalsOf(r.expected),
                                    ),
                            })
                          }
                          aria-invalid={bad}
                          aria-describedby={describedBy}
                        />
                      )}
                    </Field>
                  );
                })}
              </div>
              <Field id="declare-note" label="Note (optional)">
                {({ id }) => (
                  <Textarea
                    id={id}
                    value={note}
                    maxLength={255}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="For example: UGX 2,000 short, change given to a saver"
                  />
                )}
              </Field>
              {declare.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {errorMessage(declare.error)}
                  </AlertDescription>
                </Alert>
              )}
              <Button type="submit" disabled={declare.isPending}>
                {declare.isPending ? 'Saving…' : 'Declare cash'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DayTable({
  rows,
  showAgent,
  actions,
}: {
  rows: DayEndRow[];
  showAgent?: boolean;
  actions?: (r: DayEndRow) => React.ReactNode;
}) {
  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            {showAgent && <TableHead>Admin</TableHead>}
            <TableHead>Currency</TableHead>
            <TableHead className="text-right">Collected</TableHead>
            <TableHead className="text-right">Handed over</TableHead>
            <TableHead className="text-right">Expected</TableHead>
            <TableHead className="text-right">Declared</TableHead>
            <TableHead className="text-right">Difference</TableHead>
            <TableHead>Status</TableHead>
            {actions && (
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const diff = r.difference === null ? null : Number(r.difference);
            return (
              <TableRow key={`${r.agent.id}-${r.currency}`}>
                {showAgent && (
                  <TableCell className="font-medium">
                    {r.agent.fullName ?? '—'}
                  </TableCell>
                )}
                <TableCell>{r.currency}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.collectedFormatted}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.handedOverFormatted}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.expectedFormatted}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.declaredFormatted ?? '—'}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-right font-medium tabular-nums',
                    diff !== null && diff < 0 && 'text-destructive',
                    diff !== null &&
                      diff > 0 &&
                      'text-amber-700 dark:text-amber-300',
                  )}
                >
                  {diff === null
                    ? '—'
                    : diff === 0
                      ? 'Balanced'
                      : `${diff < 0 ? 'Short' : 'Over'} ${r.differenceFormatted!.replace(/^-/, '')}`}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary" className={STYLES[r.status]}>
                    {DAY_END_STATUS_LABELS[r.status]}
                  </Badge>
                  {r.changedSinceSubmitted && (
                    <div className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                      <TriangleAlert className="size-3" aria-hidden />
                      Expected changed since declared
                    </div>
                  )}
                  {r.agentNote && (
                    <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                      Admin: {r.agentNote}
                    </div>
                  )}
                  {r.reviewNote && (
                    <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                      Review: {r.reviewNote}
                    </div>
                  )}
                </TableCell>
                {actions && (
                  <TableCell className="text-right">{actions(r)}</TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
