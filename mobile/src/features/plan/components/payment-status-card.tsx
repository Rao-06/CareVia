import { NoticeBanner } from '@/components/ui';
import { formatLongDate, toIsoDate } from '@/utils/date';

import type { PaymentRequest } from '../types';

const METHOD: Record<PaymentRequest['method'], string> = { bank_transfer: 'Meezan Bank', easypaisa: 'Easypaisa' };
const day = (iso: string) => formatLongDate(toIsoDate(new Date(iso)));

/**
 * The latest payment the patient sent: being checked, approved, or rejected
 * (with Carevia's reason, so they know what to fix).
 */
export function PaymentStatusCard({ request }: { request: PaymentRequest }) {
  const sent = `${METHOD[request.method]} · transaction ID ${request.transactionId} · sent ${day(request.submittedAt)}`;
  if (request.status === 'pending') {
    return (
      <NoticeBanner
        tone="info"
        title="We're checking your payment"
        message={`${sent}. Premium switches on as soon as Carevia has matched it with the account, usually within one working day.`}
      />
    );
  }
  if (request.status === 'rejected') {
    return (
      <NoticeBanner
        tone="warning"
        title="Your payment could not be confirmed"
        message={`${sent}.${request.reason ? ` Carevia says: “${request.reason}”` : ''} Please check the details and send them again.`}
      />
    );
  }
  return (
    <NoticeBanner
      tone="success"
      title="Payment confirmed"
      message={`${sent}${request.reviewedAt ? `, confirmed ${day(request.reviewedAt)}` : ''}. Thank you!`}
    />
  );
}
