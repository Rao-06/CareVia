import type { MedicineForm } from '@/features/medicines/types';

/**
 * How sure the reader is about one extracted value.
 * - high: clearly readable. Still shown to the patient for confirmation.
 * - low: partly readable or ambiguous. Flagged "Please check".
 * - unreadable: could not be read. Value is null; the patient fills it in.
 */
export type ExtractionConfidence = 'high' | 'low' | 'unreadable';

export interface ExtractedField<T> {
  value: T | null;
  confidence: ExtractionConfidence;
}

/** What happened to an extracted medicine during the patient's review. */
export type CandidateStatus = 'pending' | 'added' | 'skipped';

/** One medicine found on a prescription photo. Never added until the patient confirms it. */
export interface MedicineCandidate {
  id: string;
  name: ExtractedField<string>;
  strength: ExtractedField<string>;
  form: ExtractedField<MedicineForm>;
  doseAmount: ExtractedField<string>;
  instructions: ExtractedField<string>;
  status: CandidateStatus;
  /** The medicine created from this candidate, once added. */
  medicineId: string | null;
}

/**
 * Where an extraction came from.
 * - ai: the Carevia backend's AI reader (Module 10).
 * - sample: made-up development data for previewing the review flow.
 */
export type ExtractionSource = 'ai' | 'sample';

export interface PrescriptionExtraction {
  source: ExtractionSource;
  extractedAt: string;
  doctorName: ExtractedField<string>;
  issuedDate: ExtractedField<string>;
  candidates: MedicineCandidate[];
  /** General notes from the reader, e.g. "Part of the page is blurry". */
  warnings: string[];
}

export interface Prescription {
  id: string;
  userId: string;
  /**
   * The photo. In the preview it is a local file that stays on this device;
   * with the backend it is a private server path (e.g. "/prescriptions/<id>/photo"),
   * shown with the patient's sign-in (see privateImage).
   */
  imageUri: string;
  doctorName: string | null;
  /** 'YYYY-MM-DD' or null. */
  issuedDate: string | null;
  notes: string | null;
  extraction: PrescriptionExtraction | null;
  createdAt: string;
  updatedAt: string;
}

export type PrescriptionInput = Pick<Prescription, 'imageUri' | 'doctorName' | 'issuedDate' | 'notes'>;

export type PrescriptionDataMode = 'development-preview' | 'backend';

export interface PrescriptionService {
  readonly mode: PrescriptionDataMode;
  list(userId: string): Promise<Prescription[]>;
  create(userId: string, input: PrescriptionInput): Promise<Prescription>;
  setExtraction(userId: string, id: string, extraction: PrescriptionExtraction): Promise<Prescription>;
  setCandidateStatus(
    userId: string,
    id: string,
    candidateId: string,
    status: CandidateStatus,
    medicineId: string | null,
  ): Promise<Prescription>;
  remove(userId: string, id: string): Promise<void>;
}

/** Result of asking a reader to extract medicines from a prescription photo. */
export type ReadResult =
  | { status: 'ok'; extraction: PrescriptionExtraction }
  | { status: 'unavailable'; message: string }
  /** The account is on Basic: the server refused AI reading (403 premium_required). */
  | { status: 'premium_required'; message: string }
  | { status: 'failed'; message: string };

/**
 * Reads a saved prescription's photo. The backend version asks the Carevia
 * server, which holds the AI provider's key — AI keys are never shipped inside
 * the mobile app.
 */
export interface PrescriptionReader {
  /** False when automatic reading cannot be used at all (e.g. no backend). */
  readonly available: boolean;
  read(prescription: Pick<Prescription, 'id' | 'imageUri'>): Promise<ReadResult>;
}
