import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth, useMe } from '@/features/auth/auth';

/** The saver portal (/my) is built after the admin portal. */
export function SaverHomePage() {
  const user = useMe().data!;
  const { logout } = useAuth();
  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Hello, {user.fullName}</CardTitle>
          <CardDescription>
            The saver portal is coming soon. Your balances, history and
            statements are in the LUAW mobile app.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => void logout()}>
            Sign out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
