import { Badge } from '@/components/ui/badge';
import { DAY_END_STATUS_LABELS, type DayEndStatus } from './api';

const STYLES: Record<DayEndStatus, string> = {
  NOT_SUBMITTED: 'bg-muted text-muted-foreground',
  OPEN: 'bg-muted text-muted-foreground',
  SUBMITTED:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  RECONCILED: 'bg-primary/10 text-primary',
  FLAGGED: 'bg-destructive/10 text-destructive',
};

export function DayEndStatusBadge({ status }: { status: DayEndStatus }) {
  return (
    <Badge variant="secondary" className={STYLES[status]}>
      {DAY_END_STATUS_LABELS[status]}
    </Badge>
  );
}
