import { QRCodeSVG } from 'qrcode.react';
import { LoadError } from '@/components/states';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMyCard } from '../api';

/**
 * The saver's card, the same as in the mobile app: a QR code the collector
 * scans to find them, with their customer number to type in if the camera
 * can't read it.
 */
export function MyCardPage() {
  const card = useMyCard();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">My card</h1>
      {card.isPending && <Skeleton className="mx-auto h-96 w-full max-w-sm" />}
      {card.isError && <LoadError error={card.error} />}
      {card.data && (
        <Card className="mx-auto max-w-sm">
          <CardContent className="flex flex-col items-center gap-4 text-center">
            <p className="font-medium">
              Show this to your collector to record your savings.
            </p>
            {/* Dark squares on white in dark mode too: cameras need it. */}
            <div className="rounded-xl bg-white p-4">
              <QRCodeSVG
                value={card.data.qrCode}
                size={240}
                bgColor="#ffffff"
                fgColor="#000000"
                title="QR code for your savings card"
                role="img"
                aria-label="QR code for your savings card"
                data-qr={card.data.qrCode}
              />
            </div>
            <div>
              <p className="text-xl font-semibold">{card.data.fullName}</p>
              {card.data.customerNumber && (
                <>
                  <p className="text-sm text-muted-foreground">
                    Customer number
                  </p>
                  <p className="text-lg font-semibold tracking-widest">
                    {card.data.customerNumber}
                  </p>
                </>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              The card only finds your account. It can&apos;t be used to take
              money out: withdrawals are paid at the office with a code sent to
              your phone.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
