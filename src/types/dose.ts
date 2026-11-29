/**
 * Shared dose types used by the dashboard, Medication Scheduling and, later,
 * Medication History. A dose is one planned intake of one medicine.
 */

/** What the patient (or an authorised caregiver) recorded for a dose. */
export type DoseAction = 'taken' | 'skipped';

/** Who marked a dose: the patient, or a caregiver the patient allowed to. */
export interface DoseRecorder {
  role: 'patient' | 'caregiver';
  userId: string;
  name: string;
}

export interface DoseRecord {
  action: DoseAction;
  /** ISO timestamp of when the record was made. */
  recordedAt: string;
  recordedBy: DoseRecorder;
}

export interface ScheduledDose {
  /** Stable id: `${scheduleId}@${YYYY-MM-DD}T${HH:mm}`. */
  id: string;
  medicineId: string;
  /** The schedule that produced this dose (null for sample data). */
  scheduleId: string | null;
  medicineName: string;
  /** As written on the label or prescription, e.g. "500 mg". Null if not entered. */
  strength: string | null;
  /** Amount per dose exactly as the patient entered it, e.g. "1 tablet". */
  doseAmount: string | null;
  /**
   * Instructions exactly as the patient entered or confirmed them from their
   * prescription. Carevia never generates dosage instructions.
   */
  instructions: string | null;
  /** ISO timestamp of the planned time. */
  scheduledAt: string;
  /** How long after the planned time the dose counts as "due" before it becomes "missed". */
  dueWindowMinutes: number;
  /**
   * Only an explicit record counts as taken or skipped. A delivered reminder
   * notification is never treated as proof that a medicine was taken.
   */
  record: DoseRecord | null;
}
