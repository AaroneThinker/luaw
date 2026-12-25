import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * A secret the API gives back only once, such as a temporary password or a
 * device setup code, with a copy button. `children` says what to do with it.
 */
export function OneTimeCode({
  value,
  children,
}: {
  value: string;
  children: React.ReactNode;
}) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <code
          data-testid="one-time-code"
          className="rounded-md border bg-muted px-3 py-2 font-mono text-lg tracking-wider select-all"
        >
          {value}
        </code>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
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
          Couldn&apos;t copy it. Select it and copy it yourself.
        </p>
      )}
      <div className="text-sm text-muted-foreground">{children}</div>
    </div>
  );
}
