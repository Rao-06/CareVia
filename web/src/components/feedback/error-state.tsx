import { AlertCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';

export interface ErrorStateProps {
  title?: string;
  message: string;
  /** Shows a "Try again" button when given. */
  onRetry?: () => void;
}

/** A section or page that could not load, with an optional retry. */
export function ErrorState({ title = 'Something went wrong', message, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-danger-soft text-danger">
        <AlertCircle className="size-5" />
      </span>
      <h2 className="mt-1 text-base font-bold text-ink">{title}</h2>
      <p className="max-w-sm text-sm text-ink-secondary">{message}</p>
      {onRetry ? (
        <Button onClick={() => onRetry()} size="sm" className="mt-3">
          Try again
        </Button>
      ) : null}
    </div>
  );
}
