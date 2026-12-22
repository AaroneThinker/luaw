import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { homeFor, useAuth, useMe, type Role } from '@/features/auth/auth';
import { errorMessage } from '@/lib/api';

/**
 * Shows `children` only to a signed-in user with one of `roles` (any role
 * when left out). This only shapes the screens: the API checks the role on
 * every request too.
 *
 * - Not signed in: to /login, coming back here afterwards.
 * - Temporary password: to /change-password first.
 * - Wrong role: to their own portal.
 */
export function RequireUser({
  roles,
  children,
}: {
  roles?: Role[];
  children: ReactNode;
}) {
  const { signedIn, logout } = useAuth();
  const me = useMe();
  const location = useLocation();

  if (!signedIn) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }
  if (me.isPending) return <FullPageMessage>Loading…</FullPageMessage>;
  if (me.isError) {
    return (
      <FullPageMessage>
        <p>{errorMessage(me.error, "Couldn't load your account.")}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" onClick={() => void me.refetch()}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </FullPageMessage>
    );
  }

  const user = me.data;
  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={homeFor(user.role)} replace />;
  }
  return children;
}

/** `/`: each role's own home. */
export function HomeRedirect() {
  const me = useMe();
  if (!me.data) return <FullPageMessage>Loading…</FullPageMessage>;
  return <Navigate to={homeFor(me.data.role)} replace />;
}

export function FullPageMessage({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex min-h-svh items-center justify-center p-4 text-center text-muted-foreground"
    >
      <div>{children}</div>
    </div>
  );
}
