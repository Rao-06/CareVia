import type { Medicine } from '@/features/medicines/types';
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
}

export type CareEventType =
  'invited' | 'accepted' | 'declined' | 'permissions_changed' | 'revoked' | 'cancelled' | 'left' | 'dose_recorded';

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
  todayDoses: ScheduledDose[] | null;
  health: PatientProvidedHealthInfo | null;
}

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
export interface CareService {
  readonly mode: CareDataMode;
  // Patient side
  listForPatient(patient: CareActor): Promise<CareLink[]>;
  createInvite(patient: CareActor, input: InviteInput): Promise<CareLink>;
  updatePermissions(patient: CareActor, linkId: string, permissions: CarePermissions): Promise<CareLink>;
  /** Removes an active caregiver, or cancels a pending invitation. */
  revoke(patient: CareActor, linkId: string): Promise<CareLink>;
  listEvents(patient: CareActor, linkId: string): Promise<CareEvent[]>;
  // Caregiver side
  listForCaregiver(caregiver: CareActor): Promise<CareLink[]>;
  previewInvite(caregiver: CareActor, code: string): Promise<InvitePreview>;
  acceptInvite(caregiver: CareActor, code: string): Promise<CareLink>;
  declineInvite(caregiver: CareActor, code: string): Promise<void>;
  leave(caregiver: CareActor, linkId: string): Promise<void>;
  getPatientView(caregiver: CareActor, linkId: string, now: Date): Promise<PatientView>;
  recordDose(caregiver: CareActor, linkId: string, doseId: string, action: DoseAction, now: Date): Promise<void>;
  undoDose(caregiver: CareActor, linkId: string, doseId: string, now: Date): Promise<void>;
}
