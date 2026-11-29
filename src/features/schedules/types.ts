import type { DoseAction, DoseRecorder } from '@/types/dose';

/** 0 = Sunday … 6 = Saturday (same as Date.getDay()). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type ScheduleFrequency =
  | { kind: 'daily' }
  | { kind: 'weekdays'; days: Weekday[] }
  /** Every N days, counted from the start date. */
  | { kind: 'interval'; everyDays: number };

/**
 * - fixed: taken at set times; doses are planned and tracked.
 * - as_needed: only when needed, as the prescription says; no planned doses.
 */
export type ScheduleType = 'fixed' | 'as_needed';

export interface MedicationSchedule {
  id: string;
  userId: string;
  medicineId: string;
  type: ScheduleType;
  /** Times of day as 'HH:mm', sorted. Empty for as-needed. */
  times: string[];
  frequency: ScheduleFrequency;
  /** 'YYYY-MM-DD'. */
  startDate: string;
  /** 'YYYY-MM-DD' or null when ongoing. */
  endDate: string | null;
  /** Minutes after the planned time a dose stays "due" before it counts as "missed". */
  dueWindowMinutes: number;
  /**
   * ISO timestamp from which planned doses count. Set when the schedule is
   * created and whenever its timing changes, so doses that were planned
   * before the schedule existed are never shown as missed.
   */
  activeFrom: string;
  createdAt: string;
  updatedAt: string;
}

export type ScheduleInput = Pick<
  MedicationSchedule,
  'type' | 'times' | 'frequency' | 'startDate' | 'endDate' | 'dueWindowMinutes'
>;

/** One record of what happened to a planned dose. */
export interface DoseLogEntry {
  doseId: string;
  medicineId: string;
  scheduleId: string | null;
  /**
   * Copy of the medicine's details at the time of recording, so Medication
   * History can still show the record if the medicine is later deleted.
   */
  medicineName: string;
  strength: string | null;
  doseAmount: string | null;
  /** When the dose was planned. */
  scheduledAt: string;
  action: DoseAction;
  /** When it was recorded. */
  recordedAt: string;
  /** The patient, or a caregiver with permission to record doses. */
  recordedBy: DoseRecorder;
}

export type ScheduleDataMode = 'development-preview' | 'backend';

export interface ScheduleService {
  readonly mode: ScheduleDataMode;
  list(userId: string): Promise<MedicationSchedule[]>;
  /** Creates or replaces the schedule of a medicine. */
  save(userId: string, medicineId: string, input: ScheduleInput): Promise<MedicationSchedule>;
  removeForMedicine(userId: string, medicineId: string): Promise<void>;
}

export interface DoseLogService {
  list(userId: string): Promise<DoseLogEntry[]>;
  /** Records (or replaces) what happened to a dose. */
  record(userId: string, entry: DoseLogEntry): Promise<DoseLogEntry>;
  /** Removes the record of a dose (undo). */
  clear(userId: string, doseId: string): Promise<void>;
}
