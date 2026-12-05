import type { ComponentProps, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

import { cn } from '@/utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white shadow-button hover:bg-primary-deep',
  secondary: 'bg-surface text-primary ring-1 ring-line-strong hover:bg-mint',
  ghost: 'text-primary hover:bg-mint',
  danger: 'bg-danger text-white hover:bg-[#962f2f]',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 gap-1.5 px-3 text-sm',
  md: 'h-11 gap-2 px-4 text-sm',
};

/** Button styling for something that isn't a <button>, e.g. a download link. */
export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string): string {
  return cn(
    'focus-ring inline-flex shrink-0 items-center justify-center rounded-control font-semibold whitespace-nowrap transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none [&_svg]:size-4 [&_svg]:shrink-0',
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, disables the button and keeps its width. */
  loading?: boolean;
  /** Icon before the label, e.g. <Plus />. Sized automatically. */
  icon?: ReactNode;
}

/** The one button. Defaults to type="button" so it never submits a form by accident. */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
      {...rest}>
      {loading ? <Loader2 aria-hidden="true" className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  /** Required: what the button does, read by screen readers and shown as a tooltip. */
  label: string;
  icon: ReactNode;
  variant?: Exclude<ButtonVariant, 'primary'>;
  size?: ButtonSize;
}

/** A square icon-only button. Always has an accessible name. */
export function IconButton({ label, icon, variant = 'ghost', size = 'md', className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'focus-ring inline-flex shrink-0 items-center justify-center rounded-control transition-colors disabled:cursor-not-allowed disabled:opacity-55',
        '[&_svg]:size-[18px]',
        VARIANTS[variant],
        variant === 'ghost' && 'text-ink-secondary hover:text-primary',
        size === 'sm' ? 'size-9' : 'size-11',
        className,
      )}
      {...rest}>
      {icon}
    </button>
  );
}
