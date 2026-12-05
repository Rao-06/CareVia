import { formatLongDate, toIsoDate } from '@/utils/date';

import type { Prescription } from '../types';

export function prescriptionTitle(p: Prescription): string {
  return p.doctorName ? `Prescription from ${p.doctorName}` : 'Prescription';
}

export function prescriptionDateLine(p: Prescription): string {
  if (p.issuedDate) return `Issued ${formatLongDate(p.issuedDate)}`;
  return `Added ${formatLongDate(toIsoDate(new Date(p.createdAt)))}`;
}

/** Short review status, e.g. "2 of 3 medicines reviewed". */
export function reviewProgress(p: Prescription): { reviewed: number; total: number } | null {
  if (!p.extraction) return null;
  const total = p.extraction.candidates.length;
  const reviewed = p.extraction.candidates.filter((c) => c.status !== 'pending').length;
  return { reviewed, total };
}

/** Counts for the review screen: added to medicines, removed (not added), and still to review. */
export function reviewSummary(p: Prescription): { added: number; removed: number; toReview: number } | null {
  if (!p.extraction) return null;
  const count = (s: string) => p.extraction!.candidates.filter((c) => c.status === s).length;
  return { added: count('added'), removed: count('skipped'), toReview: count('pending') };
}

/** "2 added · 1 removed · 1 to review" (parts with zero are left out). */
export function describeReviewSummary(s: { added: number; removed: number; toReview: number }): string {
  return [
    s.added ? `${s.added} added` : null,
    s.removed ? `${s.removed} removed` : null,
    s.toReview ? `${s.toReview} to review` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
