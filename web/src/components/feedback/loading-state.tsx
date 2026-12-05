export interface LoadingStateProps {
  /** Read out by screen readers and shown under the spinner. */
  label?: string;
}

/** Centred spinner for a section or page that is loading. */
export function LoadingState({ label = 'Loading…' }: LoadingStateProps) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-3 py-10 text-center">
      <span
        aria-hidden="true"
        className="size-8 animate-spin rounded-full border-[3px] border-primary/15 border-t-emerald motion-reduce:animate-none"
      />
      <span className="text-sm font-medium text-ink-secondary">{label}</span>
    </div>
  );
}
