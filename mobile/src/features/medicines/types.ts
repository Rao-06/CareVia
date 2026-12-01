/**
 * Medicine domain types.
 *
 * Every instruction-related field (strength, dose amount, instructions) is
 * entered by the patient exactly as written on their prescription or label —
 * or, after Module 5, confirmed by the patient from OCR. Carevia never
 * generates or suggests these values.
 */

export type MedicineForm =
  'tablet' | 'capsule' | 'liquid' | 'injection' | 'drops' | 'inhaler' | 'cream' | 'patch' | 'other';

/**
 * - active: the patient is currently taking it.
 * - stopped: kept for the record but no longer taken (e.g. a finished course).
 */
export type MedicineStatus = 'active' | 'stopped';

/** How the medicine entered Carevia. 'prescription' is used by Module 5 (OCR). */
export type MedicineSource = 'manual' | 'prescription';

export interface Medicine {
  id: string;
  userId: string;
  name: string;
  /** As written on the label, e.g. "500 mg" or "250 mg/5 ml". */
  strength: string | null;
  form: MedicineForm;
  /** Amount per intake as prescribed, e.g. "1 tablet" or "10 ml". */
  doseAmount: string | null;
  /** Directions copied from the prescription, e.g. "After meals". */
  instructions: string | null;
  /** Optional: what the medicine is for, in the patient's own words. */
  reason: string | null;
  prescribedBy: string | null;
  /** 'YYYY-MM-DD' or null. */
  startDate: string | null;
  /** 'YYYY-MM-DD' or null when ongoing. */
  endDate: string | null;
  notes: string | null;
  status: MedicineStatus;
  source: MedicineSource;
  /** The prescription this medicine was added from, if any (Module 5). */
  prescriptionId: string | null;
  /**
   * ISO time the medicine was added or last marked as taking again. Planned
   * doses before this are never counted as missed (e.g. while it was stopped).
   */
  activeSince: string;
  createdAt: string;
  updatedAt: string;
}

/** Fields the patient fills in when adding or editing a medicine. */
export type MedicineInput = Pick<
  Medicine,
  | 'name'
  | 'strength'
  | 'form'
  | 'doseAmount'
  | 'instructions'
  | 'reason'
  | 'prescribedBy'
  | 'startDate'
  | 'endDate'
  | 'notes'
>;

/** Where a new medicine comes from. Defaults to a manual entry. */
export interface MedicineOrigin {
  source: MedicineSource;
  prescriptionId: string | null;
}

export type MedicineDataMode = 'development-preview' | 'backend';

/** Contract for medicine storage; the backend implementation will follow the same interface. */
export interface MedicineService {
  readonly mode: MedicineDataMode;
  list(userId: string): Promise<Medicine[]>;
  create(userId: string, input: MedicineInput, origin?: MedicineOrigin): Promise<Medicine>;
  update(userId: string, id: string, input: MedicineInput): Promise<Medicine>;
  setStatus(userId: string, id: string, status: MedicineStatus): Promise<Medicine>;
  remove(userId: string, id: string): Promise<void>;
}
