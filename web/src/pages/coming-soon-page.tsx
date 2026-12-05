import { Construction } from 'lucide-react';
import { useSearchParams } from 'react-router';

import { PageHeader } from '@/components/header/page-header';
import { Card } from '@/components/ui';
import type { NavItem } from '@/config/navigation';
import { usePageMeta } from '@/hooks/use-page-meta';

/**
 * Stands in for a page whose module isn't built yet. It says so plainly
 * instead of showing invented numbers. Replaced page by page.
 */
export function ComingSoonPage({ item }: { item: NavItem }) {
  const meta = usePageMeta();
  const [params] = useSearchParams();
  const search = params.get('search');
  const Icon = item.icon;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...meta} />
      <Card className="flex flex-col items-center px-6 py-16 text-center">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-2xl bg-mint text-emerald ring-1 ring-line">
          <Icon className="size-6" />
        </span>
        <h2 className="mt-4 text-lg font-bold text-ink">{meta.title} is coming in Module {item.module}</h2>
        <p className="mt-1 max-w-md text-sm text-ink-secondary">
          This page has not been built yet. It will show real data from the Carevia backend, never sample figures.
        </p>
        {search ? (
          <p className="mt-4 rounded-control bg-surface-sunken px-3 py-2 text-sm text-ink-secondary ring-1 ring-line">
            Search for “<span className="font-semibold text-ink">{search}</span>” will run here once user management is built.
          </p>
        ) : null}
        <p className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
          <Construction aria-hidden="true" className="size-3.5" />
          Not built yet
        </p>
      </Card>
    </div>
  );
}
