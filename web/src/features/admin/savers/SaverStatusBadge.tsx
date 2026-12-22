import { Badge } from '@/components/ui/badge';
import { SAVER_STATUS_LABELS, type SaverStatus } from './api';

const STATUS_STYLES: Record<SaverStatus, string> = {
  ACTIVE: 'bg-primary/10 text-primary',
  PENDING:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  SUSPENDED: 'bg-destructive/10 text-destructive',
  DEACTIVATED: 'bg-muted text-muted-foreground',
};

export function SaverStatusBadge({ status }: { status: SaverStatus }) {
  return (
    <Badge variant="secondary" className={STATUS_STYLES[status]}>
      {SAVER_STATUS_LABELS[status]}
    </Badge>
  );
}
