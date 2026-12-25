import { ArrowLeft, Download, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { ListSkeleton, LoadError } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { errorMessage } from '@/lib/api';
import { dateTime, dayWithYear, shortDay } from '@/lib/dates';
import { downloadStatementPdf, useStatement } from './api';
import { Stat } from './ActivityTab';

const monthFormat = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
});

/** "December 2026", from YYYY-MM. */
function monthName(month: string) {
  const [y, m] = month.split('-').map(Number);
  return monthFormat.format(new Date(y, m - 1, 1));
}

/**
 * One account's monthly statement with a PDF download: for staff, or with
 * `mine` for the signed-in saver's own account.
 */
export function StatementPage({ mine = false }: { mine?: boolean }) {
  const { id: saverId, accountId } = useParams<{
    id: string;
    accountId: string;
  }>();
  const [params, setParams] = useSearchParams();
  const month = params.get('month') ?? '';
  const statement = useStatement(accountId!, month, mine);
  const [downloading, setDownloading] = useState(false);

  const setMonth = (value: string) => setParams(value ? { month: value } : {});

  async function download() {
    if (!statement.data) return;
    const s = statement.data;
    setDownloading(true);
    try {
      await downloadStatementPdf(
        accountId!,
        s.month,
        `statement-${s.account.accountNumber}-${s.month}.pdf`,
        mine,
      );
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't download the PDF."));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Button variant="ghost" size="sm" asChild>
          <Link
            to={mine ? `/my/accounts/${accountId}` : `/admin/savers/${saverId}`}
          >
            <ArrowLeft aria-hidden />
            {mine ? 'Back to the account' : 'Back to the saver'}
          </Link>
        </Button>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="statement-month">Month</Label>
            <Input
              id="statement-month"
              type="month"
              className="w-44"
              value={month || statement.data?.month || ''}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            onClick={() => window.print()}
            disabled={!statement.data}
          >
            <Printer aria-hidden />
            Print
          </Button>
          <Button onClick={download} disabled={!statement.data || downloading}>
            <Download aria-hidden />
            {downloading ? 'Downloading…' : 'Download PDF'}
          </Button>
        </div>
      </div>

      {statement.isPending ? (
        <ListSkeleton rows={6} />
      ) : statement.isError ? (
        <LoadError error={statement.error} />
      ) : (
        (() => {
          const s = statement.data;
          const currency = s.account.currency;
          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">
                    {s.organisation}
                  </p>
                  <h1 className="text-2xl font-semibold tracking-tight">
                    Statement for {monthName(s.month)}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    {dayWithYear(s.from)} to {dayWithYear(s.to)}
                  </p>
                </div>
                <div className="text-sm sm:text-right">
                  <div className="font-medium">{s.saver.fullName}</div>
                  {s.saver.customerNumber && (
                    <div className="text-muted-foreground">
                      Customer {s.saver.customerNumber}
                    </div>
                  )}
                  <div className="text-muted-foreground">
                    Account {s.account.accountNumber} · {s.account.currencyName}
                  </div>
                </div>
              </div>

              {s.partial && (
                <Alert>
                  <AlertDescription>
                    This month isn&apos;t over: the closing balance is the
                    balance so far.
                  </AlertDescription>
                </Alert>
              )}

              <dl className="grid gap-4 sm:grid-cols-4">
                <Stat
                  label="Opening balance"
                  value={`${currency} ${s.openingBalanceFormatted}`}
                />
                <Stat
                  label="Money in"
                  value={`${currency} ${s.moneyInFormatted}`}
                />
                <Stat
                  label="Money out"
                  value={`${currency} ${s.moneyOutFormatted}`}
                />
                <Stat
                  label={s.partial ? 'Balance so far' : 'Closing balance'}
                  value={`${currency} ${s.closingBalanceFormatted}`}
                />
              </dl>

              <Card className="py-0">
                <CardContent className="px-0">
                  {s.lines.length === 0 ? (
                    <p className="p-6 text-sm text-muted-foreground">
                      Nothing went in or out of this account in{' '}
                      {monthName(s.month)}.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Receipt</TableHead>
                          <TableHead>Details</TableHead>
                          <TableHead className="text-right">Money in</TableHead>
                          <TableHead className="text-right">
                            Money out
                          </TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {s.lines.map((l) => (
                          <TableRow key={l.receiptNumber}>
                            <TableCell className="whitespace-nowrap">
                              {shortDay(l.date)}
                              <span className="ml-1 text-muted-foreground">
                                {l.time}
                              </span>
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {l.receiptNumber}
                            </TableCell>
                            <TableCell>{l.description}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {l.moneyInFormatted ?? ''}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {l.moneyOutFormatted ?? ''}
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {l.balanceFormatted}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
              <p className="text-xs text-muted-foreground">
                Only approved entries are on a statement. Made{' '}
                {dateTime(s.generatedAt)}.
              </p>
            </div>
          );
        })()
      )}
    </div>
  );
}
