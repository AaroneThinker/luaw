import { Fragment } from 'react';
import { Link } from 'react-router';
import { ListSkeleton, LoadError } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAgentsReport, type AgentFigures } from './api';
import { useReportFilters } from './filters';
import { ReportFilterBar } from './ReportFilters';

/** Super Admin: what each Admin collected and paid out, and holds now. */
export function AgentsTab() {
  const { filters } = useReportFilters();
  const report = useAgentsReport(filters);

  return (
    <div className="space-y-6">
      <ReportFilterBar range={report.data} showAgent={false} maxDays={366} />
      <p className="text-sm text-muted-foreground">
        Collections and payouts per Admin in these days. Cash in hand is what
        they hold now, whatever the days picked.
      </p>
      {report.isPending ? (
        <ListSkeleton rows={6} />
      ) : report.isError ? (
        <LoadError error={report.error} />
      ) : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Admin</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead className="text-right">Collections</TableHead>
                <TableHead className="text-right">Collected</TableHead>
                <TableHead className="text-right">Savers served</TableHead>
                <TableHead className="text-right">Paid out</TableHead>
                <TableHead className="text-right">Cash in hand now</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.data.agents.map(({ agent, currencies }) => (
                <Fragment key={agent.id}>
                  {currencies.length === 0 ? (
                    <TableRow>
                      <AgentCell agent={agent} />
                      <TableCell
                        colSpan={6}
                        className="text-sm text-muted-foreground"
                      >
                        Nothing in these days
                      </TableCell>
                    </TableRow>
                  ) : (
                    currencies.map((c, i) => (
                      <TableRow key={c.currency}>
                        {i === 0 ? (
                          <AgentCell agent={agent} rows={currencies.length} />
                        ) : null}
                        <Figures row={c} saversServed={c.saversServed} />
                      </TableRow>
                    ))
                  )}
                </Fragment>
              ))}
            </TableBody>
            {report.data.totals.length > 0 && (
              <TableFooter>
                {report.data.totals.map((t, i) => (
                  <TableRow key={t.currency}>
                    {i === 0 && (
                      <TableCell
                        rowSpan={report.data.totals.length}
                        className="align-top font-semibold"
                      >
                        Everyone
                      </TableCell>
                    )}
                    <Figures row={t} />
                  </TableRow>
                ))}
              </TableFooter>
            )}
          </Table>
        </Card>
      )}
    </div>
  );
}

function AgentCell({
  agent,
  rows = 1,
}: {
  agent: {
    id: string;
    fullName: string | null;
    username: string;
    status: string;
  };
  rows?: number;
}) {
  return (
    <TableCell rowSpan={rows} className="align-top">
      <Link
        to={`/admin/collections?agent=${agent.id}`}
        className="font-medium hover:underline"
      >
        {agent.fullName ?? agent.username}
      </Link>
      {agent.status !== 'ACTIVE' && (
        <Badge variant="secondary" className="ml-2">
          {agent.status === 'SUSPENDED'
            ? 'Suspended'
            : agent.status === 'DEACTIVATED'
              ? 'Deactivated'
              : agent.status}
        </Badge>
      )}
    </TableCell>
  );
}

function Figures({
  row,
  saversServed,
}: {
  row: AgentFigures;
  saversServed?: number;
}) {
  const { currency } = row;
  return (
    <>
      <TableCell>{currency}</TableCell>
      <TableCell className="text-right tabular-nums">
        {row.collectionsCount.toLocaleString('en')}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {row.collectionsFormatted}
        {Number(row.pendingCollections) > 0 && (
          <div className="text-xs font-normal text-muted-foreground">
            {row.pendingCollectionsFormatted} waiting
          </div>
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {saversServed === undefined ? '' : saversServed.toLocaleString('en')}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {row.withdrawalsPaidFormatted}
        {row.withdrawalsPaidCount > 0 && (
          <div className="text-xs font-normal text-muted-foreground">
            {row.withdrawalsPaidCount.toLocaleString('en')}{' '}
            {row.withdrawalsPaidCount === 1 ? 'withdrawal' : 'withdrawals'}
          </div>
        )}
      </TableCell>
      <TableCell className="text-right font-medium tabular-nums">
        {row.cashInHandFormatted}
      </TableCell>
    </>
  );
}
