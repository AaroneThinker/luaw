import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { ListSkeleton } from '@/components/states';

/**
 * The page inside a frame. While a page's file is still downloading, the
 * frame stays and the page shows as loading.
 */
export function PageOutlet() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <Outlet />
    </Suspense>
  );
}
