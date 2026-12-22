import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';

const REASON_MIN = 3;
const REASON_MAX = 255;

/**
 * A button that opens a dialog asking why (3-255 characters), for
 * rejections. `onConfirm` sends the trimmed reason; the dialog closes when
 * it resolves and shows the API's message when it fails.
 */
export function ReasonDialog({
  trigger,
  title,
  description,
  confirmLabel,
  pendingLabel,
  placeholder,
  tooShort = `Say why (at least ${REASON_MIN} characters).`,
  onConfirm,
}: {
  trigger: string;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  placeholder?: string;
  tooShort?: string;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const trimmed = reason.trim();
  const invalid = trimmed.length < REASON_MIN ? tooShort : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) {
          setReason('');
          setTried(false);
          setFailure(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="destructive">{trigger}</Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            setTried(true);
            if (invalid) return;
            setBusy(true);
            setFailure(null);
            try {
              await onConfirm(trimmed);
              setOpen(false);
              setReason('');
              setTried(false);
            } catch (err) {
              setFailure(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reason">Reason</Label>
            <Textarea
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={REASON_MAX}
              aria-invalid={tried && !!invalid}
              aria-describedby={tried && invalid ? 'reason-error' : undefined}
              placeholder={placeholder}
            />
            {tried && invalid && (
              <p id="reason-error" className="text-sm text-destructive">
                {invalid}
              </p>
            )}
          </div>
          {failure !== null && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(failure)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy ? pendingLabel : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
