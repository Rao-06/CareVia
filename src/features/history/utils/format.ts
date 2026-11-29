import type { DoseRecord } from '@/types/dose';
import { formatDayHeading, formatLongDate, formatTime, fromIsoDate, toIsoDate } from '@/utils/date';

import type { HistoryCounts, MedicineBreakdown } from '../types';

/** 'Today', 'Yesterday' or 'Saturday, 21 November'. */
export function dayLabel(isoDay: string, now: Date): string {
  if (isoDay === toIsoDate(now)) return 'Today';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (isoDay === toIsoDate(yesterday)) return 'Yesterday';
  return formatDayHeading(fromIsoDate(isoDay));
}

/** 0.857 -> '86%'. */
export const formatShare = (share: number) => `${Math.round(share * 100)}%`;

/** '18 of 21 marked as taken', or a plain message when nothing is counted yet. */
export function takenSentence(counts: HistoryCounts): string {
  if (counts.counted === 0) return 'No past doses to count yet';
  return `${counts.taken} of ${counts.counted} marked as taken`;
}

/** e.g. 'Marked as taken by you on 21 November 2026 at 8:12 PM'. */
export function describeRecord(record: DoseRecord, ownUserId: string | null): string {
  const verb = record.action === 'taken' ? 'Marked as taken' : 'Marked as skipped';
  const who =
    record.recordedBy.role === 'caregiver'
      ? `by ${record.recordedBy.name} (caregiver)`
      : record.recordedBy.userId === ownUserId
        ? 'by you'
        : `by ${record.recordedBy.name}`;
  const at = new Date(record.recordedAt);
  return `${verb} ${who} on ${formatLongDate(toIsoDate(at))} at ${formatTime(at)}`;
}

/** Whether the record was made after the dose's "missed after" window closed (a late entry). */
export function recordedLate(scheduledAt: string, dueWindowMinutes: number, record: DoseRecord): boolean {
  const deadline = new Date(scheduledAt).getTime() + Math.max(dueWindowMinutes, 0) * 60_000;
  return new Date(record.recordedAt).getTime() > deadline && dueWindowMinutes > 0;
}

export interface ShareSummaryInput {
  patientName: string;
  from: Date;
  to: Date;
  days: number;
  counts: HistoryCounts;
  byMedicine: MedicineBreakdown[];
  /** Set when the summary is for one medicine only. */
  medicineName: string | null;
}

/**
 * Plain-text summary the patient can choose to share (e.g. with their doctor).
 * It only states what was recorded in Carevia — no judgements or advice.
 */
export function shareSummaryText({
  patientName,
  from,
  to,
  days,
  counts,
  byMedicine,
  medicineName,
}: ShareSummaryInput): string {
  const lines = [
    'Carevia — medication history summary',
    `Patient: ${patientName}`,
    `Period: ${formatLongDate(toIsoDate(from))} to ${formatLongDate(toIsoDate(to))} (${days} days)`,
  ];
  if (medicineName) lines.push(`Medicine: ${medicineName}`);
  lines.push('');
  if (counts.counted === 0) {
    lines.push('No past planned doses in this period.');
  } else {
    lines.push(
      `Marked as taken: ${counts.taken} of ${counts.counted} planned doses (${formatShare(counts.takenShare ?? 0)})`,
      `Skipped: ${counts.skipped}`,
      `Missed (nothing marked in time): ${counts.missed}`,
    );
  }
  if (!medicineName && byMedicine.length > 0) {
    lines.push('', 'By medicine:');
    for (const m of byMedicine) {
      const name = [m.name, m.strength].filter(Boolean).join(' ');
      lines.push(`• ${name}: taken ${m.taken}, skipped ${m.skipped}, missed ${m.missed}`);
    }
  }
  lines.push(
    '',
    '"Taken" means the dose was marked as taken in Carevia by the patient or their caregiver. Carevia cannot confirm that a medicine was actually taken. Doses that are still due today are not counted.',
  );
  return lines.join('\n');
}
