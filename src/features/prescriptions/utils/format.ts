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
