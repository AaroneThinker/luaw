import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useCurrencies, type Currency } from '@/features/admin/savers/api';
import { useMe } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';
import { formatAmountInput, parseAmountInput } from '@/lib/format';
import {
  useAdmins,
  useLimits,
  useSetLimit,
  type CollectionLimit,
  type StaffMember,
} from './api';

export function LimitsPage() {
  const me = useMe().data!;
  const isSuper = me.role === 'SUPER_ADMIN';

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        to="/admin/collections"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Collections
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Collection limits
        </h1>
        <p className="text-sm text-muted-foreground">
          A collection above the single-collection limit, or one that takes an
          Admin&apos;s total for the day above the daily limit, is held until
          the Super Admin approves it. Days run midnight to midnight, Kampala
          time.
        </p>
      </div>
      {isSuper ? <AllLimits /> : <MyLimits adminId={me.id} />}
    </div>
  );
}

/** An Admin sees the limits that apply to them: their own, else the default. */
function MyLimits({ adminId }: { adminId: string }) {
  const limits = useLimits();
  if (limits.isPending) return <ListSkeleton rows={3} />;
  if (limits.isError) return <LoadError error={limits.error} />;

  const byCurrency = new Map<string, CollectionLimit>();
  for (const l of limits.data) {
    const current = byCurrency.get(l.currency);
    if (!current || l.agentId === adminId) byCurrency.set(l.currency, l);
  }
  const rows = [...byCurrency.values()];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your limits</CardTitle>
        <CardDescription>Only the Super Admin can change them.</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No limits are set, so nothing you collect is held.
          </p>
        ) : (
          <LimitTable rows={rows} who={() => null} />
        )}
      </CardContent>
    </Card>
  );
}

function AllLimits() {
  const limits = useLimits();
  const admins = useAdmins(true);
  const currencies = useCurrencies();
  const nameOf = (id: string | null) =>
    id === null
      ? 'Every Admin (default)'
      : (admins.data?.find((a) => a.id === id)?.fullName ?? 'An Admin');

  if (limits.isPending) return <ListSkeleton rows={4} />;
  if (limits.isError) return <LoadError error={limits.error} />;

  const codes = [...new Set(limits.data.map((l) => l.currency))];

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <LimitDialog
          trigger="Set a limit"
          currencies={currencies.data ?? []}
          admins={admins.data ?? []}
        />
      </div>
      {codes.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No limits are set, so no collection is held for approval.
          </CardContent>
        </Card>
      )}
      {codes.map((code) => {
        const rows = limits.data
          .filter((l) => l.currency === code)
          .sort((a, b) =>
            a.agentId === null
              ? -1
              : b.agentId === null
                ? 1
                : nameOf(a.agentId).localeCompare(nameOf(b.agentId)),
          );
        return (
          <Card key={code}>
            <CardHeader>
              <CardTitle>{code}</CardTitle>
              {!rows.some((r) => r.agentId === null) && (
                <CardDescription>
                  No default: Admins without their own limit are never held.
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              <LimitTable
                rows={rows}
                who={nameOf}
                edit={(l) => (
                  <LimitDialog
                    trigger="Edit"
                    triggerLabel={`Edit ${code} limit for ${nameOf(l.agentId)}`}
                    currencies={currencies.data ?? []}
                    admins={admins.data ?? []}
                    existing={l}
                  />
                )}
              />
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function LimitTable({
  rows,
  who,
  edit,
}: {
  rows: CollectionLimit[];
  who: (agentId: string | null) => string | null;
  edit?: (l: CollectionLimit) => React.ReactNode;
}) {
  const showWho = rows.some((r) => who(r.agentId) !== null);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {showWho && <TableHead>For</TableHead>}
          {!showWho && <TableHead>Currency</TableHead>}
          <TableHead className="text-right">Single collection</TableHead>
          <TableHead className="text-right">Per day</TableHead>
          {edit && (
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((l) => (
          <TableRow key={l.id}>
            {showWho ? (
              <TableCell className="font-medium">{who(l.agentId)}</TableCell>
            ) : (
              <TableCell className="font-medium">{l.currency}</TableCell>
            )}
            <TableCell className="text-right tabular-nums">
              {l.currency} {l.perTxnMaxFormatted}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {l.currency} {l.perDayMaxFormatted}
            </TableCell>
            {edit && <TableCell className="text-right">{edit(l)}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Sets a currency's limits, as the default or for one Admin. */
function LimitDialog({
  trigger,
  triggerLabel,
  currencies,
  admins,
  existing,
}: {
  trigger: string;
  triggerLabel?: string;
  currencies: Currency[];
  admins: StaffMember[];
  existing?: CollectionLimit;
}) {
  const setLimit = useSetLimit();
  const [open, setOpen] = useState(false);
  const [currency, setCurrency] = useState(existing?.currency ?? '');
  const [agentId, setAgentId] = useState(existing?.agentId ?? '');
  const [perTxn, setPerTxn] = useState('');
  const [perDay, setPerDay] = useState('');
  const [tried, setTried] = useState(false);

  const code = currency || currencies[0]?.code || '';
  const decimals = currencies.find((c) => c.code === code)?.decimalPlaces ?? 0;
  const txn = parseAmountInput(perTxn, decimals);
  const day = parseAmountInput(perDay, decimals);
  const txnError = txn ? undefined : 'Enter an amount above 0.';
  const dayError = !day
    ? 'Enter an amount above 0.'
    : txn && Number(txn) > Number(day)
      ? 'The daily limit must be at least the single-collection limit.'
      : undefined;

  const decimalsOf = (l: CollectionLimit) =>
    currencies.find((c) => c.code === l.currency)?.decimalPlaces ??
    (l.perTxnMax.includes('.') ? 2 : 0);
  const reset = () => {
    setCurrency(existing?.currency ?? '');
    setAgentId(existing?.agentId ?? '');
    setPerTxn(
      existing
        ? formatAmountInput(existing.perTxnMax, decimalsOf(existing))
        : '',
    );
    setPerDay(
      existing
        ? formatAmountInput(existing.perDayMax, decimalsOf(existing))
        : '',
    );
    setTried(false);
    setLimit.reset();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) reset();
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant={existing ? 'outline' : 'default'}
          size={existing ? 'sm' : 'default'}
          aria-label={triggerLabel}
        >
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (txnError || dayError || !txn || !day || !code) return;
            setLimit.mutate(
              {
                currencyCode: code,
                ...(agentId ? { agentId } : {}),
                perTxnMax: txn,
                perDayMax: day,
              },
              {
                onSuccess: () => {
                  setOpen(false);
                  toast.success(`${code} limits saved.`);
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {existing ? 'Change limits' : 'Set collection limits'}
            </DialogTitle>
            <DialogDescription>
              Collections above these wait for your approval. An Admin&apos;s
              own limits replace the default for them.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="limit-currency" label="Currency">
              {({ id }) => (
                <NativeSelect
                  id={id}
                  className="w-full"
                  value={code}
                  disabled={!!existing}
                  onChange={(e) => {
                    setCurrency(e.target.value);
                    setPerTxn('');
                    setPerDay('');
                  }}
                >
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field id="limit-agent" label="For">
              {({ id }) => (
                <NativeSelect
                  id={id}
                  className="w-full"
                  value={agentId}
                  disabled={!!existing}
                  onChange={(e) => setAgentId(e.target.value)}
                >
                  <option value="">Every Admin (default)</option>
                  {admins.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fullName}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field
              id="limit-txn"
              label={`Single collection (${code})`}
              error={tried ? txnError : undefined}
            >
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  value={perTxn}
                  onChange={(e) =>
                    setPerTxn(formatAmountInput(e.target.value, decimals))
                  }
                  aria-invalid={tried && !!txnError}
                  aria-describedby={describedBy}
                />
              )}
            </Field>
            <Field
              id="limit-day"
              label={`Per day (${code})`}
              error={tried ? dayError : undefined}
            >
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  value={perDay}
                  onChange={(e) =>
                    setPerDay(formatAmountInput(e.target.value, decimals))
                  }
                  aria-invalid={tried && !!dayError}
                  aria-describedby={describedBy}
                />
              )}
            </Field>
          </div>
          {setLimit.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {errorMessage(setLimit.error)}
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={setLimit.isPending}>
              {setLimit.isPending ? 'Saving…' : 'Save limits'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
