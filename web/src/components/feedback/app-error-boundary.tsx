import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Last line of defence: if anything outside the router crashes while
 * rendering, show a calm full-page message instead of a blank screen.
 * (Errors inside pages are handled by the router's RouteErrorPage.)
 * Technical details are shown in development only.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[carevia-admin] unexpected error:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <section role="alert" className="w-full max-w-md rounded-3xl border border-glass-border bg-glass-strong p-8 text-center">
          <h1 className="text-xl font-bold text-ink">Carevia Admin stopped working</h1>
          <p className="mt-2 text-sm text-ink-secondary">An unexpected problem occurred. Reloading the page usually fixes it.</p>
          {import.meta.env.DEV ? (
            <pre className="mt-4 overflow-x-auto rounded-xl bg-mint p-3 text-left text-xs text-ink">{error.message}</pre>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald">
            Reload page
          </button>
        </section>
      </main>
    );
  }
}
