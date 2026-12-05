import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

export interface EmptyStateProps {
  title: string;
  message?: string;
  /** Optional icon; defaults to an empty tray. */
  icon?: ReactNode;
  /** Optional action, e.g. a "Clear filters" button. */
  action?: ReactNode;
}

/** A section that loaded correctly but has nothing to show. */
export function EmptyState({ title, message, icon, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-mint text-emerald ring-1 ring-line [&_svg]:size-5">
        {icon ?? <Inbox />}
      </span>
      <h2 className="mt-1 text-base font-bold text-ink">{title}</h2>
      {message ? <p className="max-w-sm text-sm text-ink-secondary">{message}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
