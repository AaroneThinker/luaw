import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { STATUS_LABELS, type WithdrawalStatus } from './api';

const STYLES: Record<WithdrawalStatus, string> = {
  PENDING:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  APPROVED: 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200',
  PAID: 'bg-primary/10 text-primary',
  REJECTED: 'bg-destructive/10 text-destructive',
  CANCELLED: 'bg-muted text-muted-foreground',
};

export function StatusBadge({ status }: { status: WithdrawalStatus }) {
  return (
    <Badge variant="secondary" className={cn(STYLES[status])}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}
