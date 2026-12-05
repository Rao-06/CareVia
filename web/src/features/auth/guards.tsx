import type { ReactNode } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';

import { ErrorState, LoadingState } from '@/components/feedback';

import { useAdminSession } from './admin-session';

function FullPage({ children }: { children: ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center p-6">{children}</main>;
}

/** Only a path inside this app may be a "go back to" target, never another site. */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/';
}

/**
 * Shows its children only to a signed-in admin; anyone else goes to the
 * sign-in page, which brings them back here afterwards. This is a convenience
 * for the screen: the backend checks the session on every admin request.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { state, recheck } = useAdminSession();
  const location = useLocation();

  if (state.status === 'checking') {
    return (
      <FullPage>
        <LoadingState label="Opening Carevia Admin…" />
      </FullPage>
    );
  }
  if (state.status === 'unreachable') {
    return (
      <FullPage>
        <ErrorState title="Carevia Admin can't start" message={state.error.message} onRetry={recheck} />
      </FullPage>
    );
  }
  if (state.status === 'signed-out') {
    const params = new URLSearchParams();
    const here = location.pathname + location.search;
    // After choosing "Sign out" there is nothing to return to.
    if (here !== '/' && state.reason !== 'signed-out') params.set('next', here);
    if (state.reason === 'expired') params.set('reason', 'expired');
    const query = params.toString();
    return <Navigate to={`/login${query ? `?${query}` : ''}`} replace />;
  }
  return children;
}

/** The sign-in page: a signed-in admin is sent straight on. */
export function RedirectIfSignedIn({ children }: { children: ReactNode }) {
  const { state } = useAdminSession();
  const [params] = useSearchParams();
  if (state.status === 'checking') {
    return (
      <FullPage>
        <LoadingState label="Opening Carevia Admin…" />
      </FullPage>
    );
  }
  if (state.status === 'signed-in') return <Navigate to={safeNext(params.get('next'))} replace />;
  return children;
}
