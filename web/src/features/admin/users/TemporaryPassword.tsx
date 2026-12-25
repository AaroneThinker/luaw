import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * A temporary password, shown this once: the API never gives it again.
 * The person must choose their own password when they first sign in.
 */
export function TemporaryPassword({
  name,
  password,
}: {
  name: string;
  password: string;
}) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <code
          data-testid="temporary-password"
          className="rounded-md border bg-muted px-3 py-2 font-mono text-lg tracking-wider select-all"
        >
          {password}
        </code>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(password);
              setCopy('copied');
            } catch {
              setCopy('failed');
            }
          }}
        >
          {copy === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copy === 'copied' ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {copy === 'failed' && (
        <p className="text-sm text-destructive">
          Couldn&apos;t copy it. Select the password and copy it yourself.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Give it to {name} in person, not by message. It is shown only now: once
        you leave, nobody can see it again. They choose their own password when
        they first sign in.
      </p>
    </div>
  );
}
