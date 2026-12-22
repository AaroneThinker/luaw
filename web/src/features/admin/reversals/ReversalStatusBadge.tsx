import { Badge } from '@/components/ui/badge';
import { REVERSAL_STATUS_LABELS, type ReversalStatus } from './api';

const STYLES: Record<ReversalStatus, string> = {
  PENDING:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  APPROVED: 'bg-primary/10 text-primary',
  REJECTED: 'bg-muted text-muted-foreground',
};

export function ReversalStatusBadge({ status }: { status: ReversalStatus }) {
  return (
    <Badge variant="secondary" className={STYLES[status]}>
      {REVERSAL_STATUS_LABELS[status]}
    </Badge>
  );
}
