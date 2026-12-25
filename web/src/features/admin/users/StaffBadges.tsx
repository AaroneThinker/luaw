import { Badge } from '@/components/ui/badge';
import { STAFF_STATUS_LABELS, type StaffStatus } from './api';

const STATUS_STYLES: Record<StaffStatus, string> = {
  ACTIVE: 'bg-primary/10 text-primary',
  SUSPENDED: 'bg-destructive/10 text-destructive',
  DEACTIVATED: 'bg-muted text-muted-foreground',
};

export function StaffStatusBadge({ status }: { status: StaffStatus }) {
  return (
    <Badge variant="secondary" className={STATUS_STYLES[status]}>
      {STAFF_STATUS_LABELS[status]}
    </Badge>
  );
}

/** Locked out after too many wrong passwords. */
export function LockedBadge() {
  return (
    <Badge
      variant="secondary"
      className="bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
    >
      Locked out
    </Badge>
  );
}
