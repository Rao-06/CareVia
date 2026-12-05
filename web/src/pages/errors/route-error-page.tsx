import { isRouteErrorResponse, useRouteError } from 'react-router';

import { NotFoundPage } from './not-found-page';

/**
 * The router shows this when a page crashes while rendering (or a route
 * reports an error), instead of a blank screen. Details appear in development only.
 */
export function RouteErrorPage() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;

  console.error('[carevia-admin] page error:', error);
  const detail = error instanceof Error ? error.message : isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : null;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section role="alert" className="w-full max-w-md rounded-3xl border border-glass-border bg-glass-strong p-8 text-center">
        <h1 className="text-xl font-bold text-ink">This page couldn’t be shown</h1>
        <p className="mt-2 text-sm text-ink-secondary">Something went wrong while opening it. Try again, or go back to the dashboard.</p>
        {import.meta.env.DEV && detail ? (
          <pre className="mt-4 overflow-x-auto rounded-xl bg-mint p-3 text-left text-xs text-ink">{detail}</pre>
        ) : null}
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald">
            Try again
          </button>
          <a
            href="/"
            className="rounded-xl px-4 py-2 text-sm font-semibold text-primary ring-1 ring-line hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald">
            Dashboard
          </a>
        </div>
      </section>
    </main>
  );
}
