import { Ban, Clock } from 'lucide-react';

import { Badge } from '@/components/ui';

import type { Payment } from './api';

export function PaymentStatusBadge({ status }: { status: Payment['status'] }) {
  return status === 'verified' ? <Badge tone="success">Verified</Badge> : <Badge tone="neutral" icon={<Ban />}>Voided</Badge>;
}

/** Days left, with a warning tone in the last week. */
export function DaysLeft({ days }: { days: number }) {
  if (days <= 7) return <Badge tone="warning" icon={<Clock />}>{days === 1 ? '1 day left' : `${days} days left`}</Badge>;
  return <span className="text-xs text-ink-secondary">{days} days left</span>;
}
