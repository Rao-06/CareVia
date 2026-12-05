import { validateEmail } from '@/validation/rules';

import { describeReportPeriod, type Report } from './build-report';

/** "Carevia — Taken / Skipped / Missed Summary (1 December 2026 to 15 December 2026 (15 days))". */
export function reportEmailSubject(report: Report): string {
  return `${report.sample ? '[SAMPLE] ' : ''}Carevia — ${report.title} (${describeReportPeriod(report)})`;
}

export const OTHER_ADDRESS_CONSENT =
  'I want to send my health information to this address, and I trust the person who reads it.';

/**
 * Checks a destination before a report is emailed. Reports contain health
 * information, so an address other than the patient's own registered email
 * needs their explicit agreement first.
 */
export function checkReportRecipient(input: {
  to: string;
  ownEmail: string;
  consentForOther: boolean;
}): { ok: true; to: string; isOwn: boolean } | { ok: false; field: 'to' | 'consent'; message: string } {
  const invalid = validateEmail(input.to);
  if (invalid) return { ok: false, field: 'to', message: invalid.replace('your email address', 'an email address') };
  const to = input.to.trim();
  const isOwn = to.toLowerCase() === input.ownEmail.trim().toLowerCase();
  if (!isOwn && !input.consentForOther) {
    return { ok: false, field: 'consent', message: 'Please confirm that you want to send your report to this address.' };
  }
  return { ok: true, to, isOwn };
}
