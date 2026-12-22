import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/field';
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
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useMe } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';
import { RECEIPT_PATTERN, useRequestReversal } from './api';

const REASON_MIN = 5;
const REASON_MAX = 255;

/**
 * Asks to reverse a collection (RC-) or payout (WD-). From a receipt page the
 * number is filled in; from the reversals list it is typed.
 */
export function ReverseDialog({
  receiptNumber: fixed,
  trigger,
}: {
  receiptNumber?: string;
  trigger: string;
}) {
  const me = useMe().data!;
  const isSuper = me.role === 'SUPER_ADMIN';
  const request = useRequestReversal();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);

  const receipt = (fixed ?? typed).trim().toUpperCase();
  const receiptError = RECEIPT_PATTERN.test(receipt)
    ? undefined
    : 'Enter a collection or payout receipt number, e.g. RC-20261222-7F3K9Q.';
  const reasonError =
    reason.trim().length < REASON_MIN
      ? `Say what went wrong (at least ${REASON_MIN} characters).`
      : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setTyped('');
          setReason('');
          setTried(false);
          request.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant={fixed ? 'outline' : 'default'}>{trigger}</Button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (receiptError || reasonError) return;
            request.mutate(
              { receiptNumber: receipt, reason: reason.trim() },
              {
                onSuccess: (r) => {
                  setOpen(false);
                  toast.success(
                    r.status === 'APPROVED'
                      ? `Reversed. Receipt ${r.receiptNumber}; the saver was told.`
                      : 'Reversal asked for. It waits for the Super Admin.',
                  );
                  navigate(`/admin/reversals/${r.id}`);
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {fixed ? `Reverse ${fixed}?` : 'Reverse a receipt'}
            </DialogTitle>
            <DialogDescription>
              {isSuper
                ? 'Your reversal applies at once: the balance changes and the saver is told by SMS.'
                : 'Your request waits for the Super Admin. Nothing changes until they approve it.'}{' '}
              The original receipt is never changed or deleted.
            </DialogDescription>
          </DialogHeader>
          {!fixed && (
            <Field
              id="reverse-receipt"
              label="Receipt number"
              hint="A collection (RC-…) or a payout (WD-…)."
              error={tried ? receiptError : undefined}
            >
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  className="font-mono uppercase"
                  aria-invalid={tried && !!receiptError}
                  aria-describedby={describedBy}
                />
              )}
            </Field>
          )}
          <Field
            id="reverse-reason"
            label="What went wrong?"
            error={tried ? reasonError : undefined}
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                value={reason}
                maxLength={REASON_MAX}
                onChange={(e) => setReason(e.target.value)}
                placeholder="For example: entered twice by mistake"
                aria-invalid={tried && !!reasonError}
                aria-describedby={describedBy}
              />
            )}
          </Field>
          {request.isError && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(request.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={request.isPending}>
              {request.isPending
                ? 'Sending…'
                : isSuper
                  ? 'Reverse it'
                  : 'Ask to reverse'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
