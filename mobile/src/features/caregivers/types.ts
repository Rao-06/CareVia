import type { Medicine, MedicineInput } from '@/features/medicines/types';
import type { MedicationSchedule } from '@/features/schedules/types';
import type { PatientProvidedHealthInfo } from '@/features/profile/types';
import type { DoseAction, ScheduledDose } from '@/types/dose';

/** What a patient lets a caregiver do. Each one is chosen by the patient and can be changed at any time. */
export interface CarePermissions {
  /** See the patient's medicine list (read-only). */
  viewMedicines: boolean;
  /** See today's planned doses and whether they were taken. */
  viewTodayDoses: boolean;
  /** Mark the patient's doses as taken or skipped on their behalf. */
  recordDoses: boolean;
  /** See blood group, allergies and health notes. */
  viewHealthInfo: boolean;
}

export type CarePermissionKey = keyof CarePermissions;

/**
 * - pending: invited, waiting for the caregiver to accept.
 * - active: the caregiver accepted and has the permitted access.
 * - declined / revoked / left / cancelled / expired: no access.
 */
export type CareLinkStatus = 'pending' | 'active' | 'declined' | 'revoked' | 'left' | 'cancelled' | 'expired';

export interface CareLink {
  id: string;
  patientUserId: string;
  patientName: string;
  /** Name and relationship as the patient typed them. */
  caregiverName: string;
  relationship: string | null;
  /** The invitation only works for an account with this email. */
  caregiverEmail: string;
  /** Set when the caregiver accepts. */
  caregiverUserId: string | null;
  /** One-time code; cleared once the invitation is used, cancelled or expired. */
  inviteCode: string | null;
  inviteExpiresAt: string;
  status: CareLinkStatus;
  permissions: CarePermissions;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  /**
   * Set when the caregiver asked to stop helping. The link stays active until
   * the patient approves (it then ends) or asks them to keep helping.
   */
  leaveRequestedAt?: string | null;
}

export type CareEventType =
  | 'invited'
  | 'accepted'
  | 'declined'
  | 'permissions_changed'
  | 'revoked'
  | 'cancelled'
  | 'left'
  | 'leave_requested'
  | 'leave_declined'
  | 'dose_recorded'
  | 'suggested'
  | 'suggestion_kept'
  | 'suggestion_removed';

/** Access history the patient can always see: who could do what, and when. */
export interface CareEvent {
  id: string;
  linkId: string;
  patientUserId: string;
  at: string;
  type: CareEventType;
  /** Plain-language description, e.g. "Ali marked Sample A (8:00 AM) as taken". */
  description: string;
}

export interface InviteInput {
  caregiverName: string;
  caregiverEmail: string;
  relationship: string | null;
  permissions: CarePermissions;
}

/** Minimal identity the care service needs about the signed-in person. */
export interface CareActor {
  userId: string;
  name: string;
  email: string;
}

/** What a caregiver sees before accepting. */
export interface InvitePreview {
  linkId: string;
  patientName: string;
  permissions: CarePermissions;
  expiresAt: string;
}

/**
 * Everything a caregiver may see about one patient. Fields the patient has not
 * shared are null — they are never sent, not merely hidden on screen.
 */
export interface PatientView {
  link: CareLink;
  medicines: Medicine[] | null;
  /** The times set for each medicine (with "See my medicines"). */
  schedules?: MedicationSchedule[] | null;
  /** The patient's prescriptions (with "See my medicines"). */
  prescriptions?: SharedPrescription[] | null;
  todayDoses: ScheduledDose[] | null;
  /** Planned doses from today for 7 days, for reminders on the caregiver's phone (with "See today's doses"). */
  upcomingDoses?: ScheduledDose[] | null;
  health: PatientProvidedHealthInfo | null;
}

/** A prescription the patient shares with their caregiver (read-only). */
export interface SharedPrescription {
  id: string;
  /** Server path of the photo, shown with the signed-in token. */
  imageUri: string;
  doctorName: string | null;
  issuedDate: string | null;
  notes: string | null;
  createdAt: string;
}

/**
 * A medicine or prescription photo a caregiver sent for the patient. Nothing
 * is added to the patient's records until the patient keeps it.
 */
export interface CareSuggestion {
  id: string;
  linkId: string;
  caregiverName: string;
  kind: 'medicine' | 'prescription';
  medicine: MedicineSuggestionInput | null;
  notes: string | null;
  /** Server path of the photo (prescription), shown with the signed-in token. */
  photoUri: string | null;
  status: 'pending' | 'kept' | 'removed';
  createdAt: string;
  decidedAt: string | null;
}

/** The medicine details a caregiver suggests (the same fields as adding a medicine). */
export type MedicineSuggestionInput = MedicineInput;

export class CareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CareError';
  }
}

export type CareDataMode = 'development-preview' | 'backend';

/**
 * Caregiver access. With a backend, every one of these checks happens on the
 * server; the app never decides on its own what a caregiver may see.
 */
/** What the patient may change about a caregiver after inviting them. */
export type CareDetailsInput = Pick<CareLink, 'caregiverName' | 'relationship'>;

export interface CareService {
  readonly mode: CareDataMode;
  // Patient side
  listForPatient(patient: CareActor): Promise<CareLink[]>;
  createInvite(patient: CareActor, input: InviteInput): Promise<CareLink>;
  updatePermissions(patient: CareActor, linkId: string, permissions: CarePermissions): Promise<CareLink>;
  /** The patient's own name and relationship for a caregiver. The email cannot change. */
  updateDetails(patient: CareActor, linkId: string, details: CareDetailsInput): Promise<CareLink>;
  /** Removes an active caregiver, or cancels a pending invitation. */
  revoke(patient: CareActor, linkId: string): Promise<CareLink>;
  listEvents(patient: CareActor, linkId: string): Promise<CareEvent[]>;
  // Caregiver side
  listForCaregiver(caregiver: CareActor): Promise<CareLink[]>;
  previewInvite(caregiver: CareActor, code: string): Promise<InvitePreview>;
  acceptInvite(caregiver: CareActor, code: string): Promise<CareLink>;
  declineInvite(caregiver: CareActor, code: string): Promise<void>;
  /** Asks the patient to approve stopping. Access stays until they decide. */
  leave(caregiver: CareActor, linkId: string): Promise<CareLink>;
  /** Withdraws the caregiver's request to stop helping. */
  cancelLeave(caregiver: CareActor, linkId: string): Promise<CareLink>;
  /** Patient side: lets the caregiver stop (the link ends). */
  approveLeave(patient: CareActor, linkId: string): Promise<CareLink>;
  /** Patient side: asks the caregiver to keep helping (the request is cleared). */
  declineLeave(patient: CareActor, linkId: string): Promise<CareLink>;
  getPatientView(caregiver: CareActor, linkId: string, now: Date): Promise<PatientView>;
  recordDose(caregiver: CareActor, linkId: string, doseId: string, action: DoseAction, now: Date): Promise<void>;
  undoDose(caregiver: CareActor, linkId: string, doseId: string, now: Date): Promise<void>;
}
