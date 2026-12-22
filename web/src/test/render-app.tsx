import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { ME_KEY, type Me } from '@/features/auth/auth';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { session } from '@/lib/api';

export const superAdmin: Me = {
  id: 'super-1',
  role: 'SUPER_ADMIN',
  status: 'ACTIVE',
  fullName: 'Grace Nakato',
  username: 'superadmin',
  email: null,
  phone: '+256700000000',
  phoneVerifiedAt: null,
  lastLoginAt: null,
  mustChangePassword: false,
};
export const admin: Me = {
  ...superAdmin,
  id: 'admin-1',
  role: 'ADMIN',
  fullName: 'Peter Okello',
  username: 'peter',
};
export const saver: Me = {
  ...superAdmin,
  id: 'saver-1',
  role: 'SAVER',
  fullName: 'Jane Saver',
  username: 'jane',
};

/** Renders the whole app at `path`, signed in as `me` (or signed out). */
export function renderApp(path: string, me?: Me) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  session.clear();
  if (me) {
    session.save({ accessToken: 'access', refreshToken: 'refresh' });
    queryClient.setQueryData(ME_KEY, me);
  }
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { router, queryClient };
}
