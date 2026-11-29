import type { ScheduledDose } from '@/types/dose';

/**
 * Status of a past dose. History never shows upcoming doses.
 * - taken / skipped: explicitly marked by the patient or an authorised caregiver.
 * - missed: the "missed after" window passed and nothing was marked.
 * - due: planned time has passed but the window is still open (today only).
 *
 * "Taken" only ever means somebody marked it as taken. A delivered reminder is
 * never counted, and Carevia cannot confirm a medicine was actually consumed.
 */
export type HistoryStatus = 'taken' | 'skipped' | 'missed' | 'due';

export interface HistoryEntry {
  dose: ScheduledDose;
  status: HistoryStatus;
  /** Local calendar day of the planned time, 'YYYY-MM-DD'. */
  day: string;
  /** The medicine was deleted; details come from the copy kept with the record. */
  medicineRemoved: boolean;
}

export interface HistoryDay {
  day: string;
  entries: HistoryEntry[];
}

export interface HistoryCounts {
  taken: number;
  skipped: number;
  missed: number;
  /** Still within the window today: not counted as taken or missed yet. */
  due: number;
  /** taken + skipped + missed (due doses are not counted). */
  counted: number;
  /** taken / counted, or null when nothing is counted yet. */
  takenShare: number | null;
}

export interface MedicineBreakdown extends HistoryCounts {
  medicineId: string;
  name: string;
  strength: string | null;
}
