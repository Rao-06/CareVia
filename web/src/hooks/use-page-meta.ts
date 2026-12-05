import { useMatches } from 'react-router';

import type { RouteHandle } from '@/config/navigation';

/** The current page's title, description and breadcrumbs, from the deepest route that has a `handle`. */
export function usePageMeta(): Partial<RouteHandle> & { title: string } {
  const matches = useMatches();
  for (let i = matches.length - 1; i >= 0; i--) {
    const handle = matches[i]?.handle as RouteHandle | undefined;
    if (handle?.title) return handle;
  }
  return { title: '' };
}
