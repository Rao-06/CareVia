import { useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { cn } from '@/utils/cn';

const CONTROL =
  'focus-ring h-11 w-full rounded-control bg-surface px-3 text-sm text-ink ring-1 ring-line-strong transition-shadow ' +
  'placeholder:text-ink-muted hover:ring-primary/40 focus-visible:ring-primary disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-muted ' +
  'aria-invalid:ring-2 aria-invalid:ring-danger';

export interface FieldProps {
  label: string;
  /** Shown under the control, e.g. format help. */
  hint?: string;
  /** Shown in red under the control and marks it invalid. */
  error?: string;
  required?: boolean;
  /** Visually hide the label (it is still read by screen readers). */
  hideLabel?: boolean;
  className?: string;
  /** Receives the ids to wire up: put them on the control. */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactElement;
}

/** Label + control + hint/error, correctly linked for screen readers. */
export function Field({ label, hint, error, required, hideLabel, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className={cn('text-sm font-semibold text-ink', hideLabel && 'sr-only')}>
        {label}
        {required ? <span aria-hidden="true" className="ml-0.5 text-danger">*</span> : null}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-sm text-ink-secondary">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface InputProps extends ComponentProps<'input'> {
  /** Icon inside the left edge, e.g. <Search />. */
  leadingIcon?: ReactNode;
}

export function Input({ className, leadingIcon, ...rest }: InputProps) {
  if (!leadingIcon) return <input className={cn(CONTROL, className)} {...rest} />;
  return (
    <div className="relative">
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted [&_svg]:size-[18px]">
        {leadingIcon}
      </span>
      <input className={cn(CONTROL, 'pl-10', className)} {...rest} />
    </div>
  );
}

export function Select({ className, children, ...rest }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select className={cn(CONTROL, 'cursor-pointer appearance-none pr-9', className)} {...rest}>
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-muted" />
    </div>
  );
}

export function Textarea({ className, ...rest }: ComponentProps<'textarea'>) {
  return <textarea className={cn(CONTROL, 'h-auto min-h-24 py-2.5', className)} {...rest} />;
}

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type'> {
  label: ReactNode;
}

export function Checkbox({ label, className, ...rest }: CheckboxProps) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm text-ink', className)}>
      <input type="checkbox" className="focus-ring size-4 cursor-pointer rounded accent-primary" {...rest} />
      {label}
    </label>
  );
}
