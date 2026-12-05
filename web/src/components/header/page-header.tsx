import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';

import type { RouteHandle } from '@/config/navigation';

export interface PageHeaderProps {
  title: string;
  description?: string;
  crumbs?: RouteHandle['crumbs'];
  /** Page-level controls on the right, e.g. the date filter or "Add user". */
  actions?: ReactNode;
}

/** Breadcrumbs, page title, description and actions, at the top of every page. */
export function PageHeader({ title, description, crumbs = [], actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {crumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="mb-1.5">
            <ol className="flex flex-wrap items-center gap-1 text-sm text-ink-secondary">
              {crumbs.map((crumb) => (
                <li key={crumb.label} className="flex items-center gap-1">
                  {crumb.to ? (
                    <Link to={crumb.to} className="focus-ring rounded font-medium hover:text-primary hover:underline">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span>{crumb.label}</span>
                  )}
                  <ChevronRight aria-hidden="true" className="size-3.5 text-ink-muted" />
                </li>
              ))}
              <li aria-current="page" className="font-semibold text-ink">
                {title}
              </li>
            </ol>
          </nav>
        ) : null}
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-[1.75rem]">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-secondary">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
