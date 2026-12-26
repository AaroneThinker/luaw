import { type ComponentType, lazy } from 'react';

/**
 * A page loaded the first time it is opened, from its own file: the first
 * download then holds only the sign-in page and the frames around pages.
 * Show it inside `PageOutlet`, which waits for it.
 *
 *     const SaversPage = lazyPage(() => import('...'), 'SaversPage');
 */
export function lazyPage<P extends object, K extends string>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
) {
  return lazy(async () => ({ default: (await load())[name] }));
}
