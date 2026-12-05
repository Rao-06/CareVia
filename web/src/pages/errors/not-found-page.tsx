import { Link } from 'react-router';
import { SearchX } from 'lucide-react';

/** Shown for any address that doesn't match a page. Fits inside the admin layout or on its own. */
export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <section className="w-full max-w-md rounded-card bg-surface p-8 text-center shadow-card ring-1 ring-line">
        <span aria-hidden="true" className="mx-auto grid size-12 place-items-center rounded-2xl bg-mint text-emerald">
          <SearchX className="size-6" />
        </span>
        <p className="mt-4 text-sm font-semibold tracking-wide text-emerald">404</p>
        <h1 className="mt-1 text-2xl font-bold text-ink">Page not found</h1>
        <p className="mt-2 text-sm text-ink-secondary">This address doesn’t exist in Carevia Admin.</p>
        <Link
          to="/"
          className="focus-ring mt-6 inline-block rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-button hover:bg-primary-deep">
          Go to the dashboard
        </Link>
      </section>
    </div>
  );
}
