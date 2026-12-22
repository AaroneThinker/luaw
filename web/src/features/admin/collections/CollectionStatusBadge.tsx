import { Badge } from '@/components/ui/badge';
import { COLLECTION_STATUS_LABELS, type CollectionStatus } from './api';

const STYLES: Record<CollectionStatus, string> = {
  PENDING:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  APPROVED: 'bg-primary/10 text-primary',
  REJECTED: 'bg-destructive/10 text-destructive',
};

export function CollectionStatusBadge({
  status,
  reversed,
}: {
  status: CollectionStatus | null;
  reversed?: boolean;
}) {
  if (reversed) {
    return (
      <Badge variant="secondary" className="bg-muted text-muted-foreground">
        Reversed
      </Badge>
    );
  }
  if (!status) return null;
  return (
    <Badge variant="secondary" className={STYLES[status]}>
      {COLLECTION_STATUS_LABELS[status]}
    </Badge>
  );
}
