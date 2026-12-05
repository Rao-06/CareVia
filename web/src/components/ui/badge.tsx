import type { ReactNode } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Circle, Clock, Crown, Info } from 'lucide-react';

import { cn } from '@/utils/cn';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'premium' | 'basic';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-sunken text-ink-secondary ring-line',
  success: 'bg-success-soft text-success ring-success/20',
  warning: 'bg-warning-soft text-warning ring-warning/20',
  danger: 'bg-danger-soft text-danger ring-danger/20',
  info: 'bg-info-soft text-info ring-info/20',
  premium: 'bg-primary-deep text-white ring-primary-deep',
  basic: 'bg-mint text-primary ring-primary/15',
};

/** Default icons, so a status is never shown by colour alone. */
const ICONS: Record<BadgeTone, ReactNode> = {
  neutral: <Circle />,
  success: <CheckCircle2 />,
  warning: <AlertTriangle />,
  danger: <Ban />,
  info: <Info />,
  premium: <Crown />,
  basic: null,
};

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  /** Replace the default icon, or pass null for none. */
  icon?: ReactNode;
  className?: string;
}

/** A small label for status, plan or type. Always icon + word for statuses. */
export function Badge({ tone = 'neutral', children, icon, className }: BadgeProps) {
  const shown = icon === undefined ? ICONS[tone] : icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset [&_svg]:size-3.5',
        TONES[tone],
        className,
      )}>
      {shown}
      {children}
    </span>
  );
}

/* Ready-made badges for the admin vocabulary, so every page words them the same. */

export type AccountStatus = 'active' | 'deactivated' | 'deleted';
export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  if (status === 'active') return <Badge tone="success">Active</Badge>;
  if (status === 'deactivated') return <Badge tone="warning">Deactivated</Badge>;
  return <Badge tone="neutral" icon={<Ban />}>Deleted</Badge>;
}

export type PlanName = 'basic' | 'premium';
export function PlanBadge({ plan }: { plan: PlanName }) {
  return plan === 'premium' ? <Badge tone="premium">Premium</Badge> : <Badge tone="basic">Basic</Badge>;
}

export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'none';
export function SubscriptionStatusBadge({ status }: { status: SubscriptionStatus }) {
  switch (status) {
    case 'active':
      return <Badge tone="success">Active</Badge>;
    case 'expired':
      return <Badge tone="warning" icon={<Clock />}>Expired</Badge>;
    case 'cancelled':
      return <Badge tone="danger">Cancelled</Badge>;
    case 'none':
      return <Badge tone="neutral">No subscription</Badge>;
  }
}
