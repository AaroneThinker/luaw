import { Construction } from 'lucide-react';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

/** A menu item whose screen is built in a later step. */
export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <Card>
        <CardHeader className="flex-row items-center gap-3">
          <Construction className="size-5 text-muted-foreground" aria-hidden />
          <div>
            <CardTitle className="text-base">Coming next</CardTitle>
            <CardDescription>
              This screen is built in a later step. The API behind it is ready.
            </CardDescription>
          </div>
        </CardHeader>
      </Card>
    </div>
  );
}
