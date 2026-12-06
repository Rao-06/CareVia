/**
 * API data shapes. They match the mobile app's types field for field
 * (mobile/src/features/<feature>/types.ts), so the app's API services can use
 * responses as-is. Database rows (snake_case) are converted by the mappers below.
 */
import { iso, isoOrNull } from '../db.js';

export type MedicineForm = 'tablet' | 'capsule' | 'liquid' | 'injection' | 'drops' | 'inhaler' | 'cream' | 'patch' | 'other';

export interface Medicine {
  id: string;
  userId: string;
  name: string;
  strength: string | null;
  form: MedicineForm;
  doseAmount: string | null;
  instructions: string | null;
  reason: string | null;
  prescribedBy: string | null;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  status: 'active' | 'stopped';
  source: 'manual' | 'prescription';
  prescriptionId: string | null;
  activeSince: string;
  createdAt: string;
  updatedAt: string;
}

export type Frequency = { kind: 'daily' } | { kind: 'weekdays'; days: number[] } | { kind: 'interval'; everyDays: number };

export interface Schedule {
  id: string;
  userId: string;
  medicineId: string;
  type: 'fixed' | 'as_needed';
  times: string[];
  frequency: Frequency;
  startDate: string;
  endDate: string | null;
  dueWindowMinutes: number;
  activeFrom: string;
  createdAt: string;
  updatedAt: string;
}

export interface DoseRecorder {
  role: 'patient' | 'caregiver';
  userId: string;
  name: string;
}

export interface DoseRecord {
  action: 'taken' | 'skipped';
  recordedAt: string;
  recordedBy: DoseRecorder;
}

export interface DoseLogEntry {
  doseId: string;
  medicineId: string;
  scheduleId: string | null;
  medicineName: string;
  strength: string | null;
  doseAmount: string | null;
  scheduledAt: string;
  action: 'taken' | 'skipped';
  recordedAt: string;
  recordedBy: DoseRecorder;
}

export interface ScheduledDose {
  id: string;
  medicineId: string;
  scheduleId: string | null;
  medicineName: string;
  strength: string | null;
  doseAmount: string | null;
  instructions: string | null;
  scheduledAt: string;
  dueWindowMinutes: number;
  record: DoseRecord | null;
}

export interface HealthInfo {
  bloodGroup: string | null;
  allergies: string;
  notes: string;
}

export interface CarePermissions {
  viewMedicines: boolean;
  viewTodayDoses: boolean;
  recordDoses: boolean;
  viewHealthInfo: boolean;
}

export type CareLinkStatus = 'pending' | 'active' | 'declined' | 'revoked' | 'left' | 'cancelled' | 'expired';

export interface CareLink {
  id: string;
  patientUserId: string;
  patientName: string;
  caregiverName: string;
  relationship: string | null;
  caregiverEmail: string;
  caregiverUserId: string | null;
  inviteCode: string | null;
  inviteExpiresAt: string;
  status: CareLinkStatus;
  permissions: CarePermissions;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  /** The caregiver asked to stop helping; the patient decides. */
  leaveRequestedAt: string | null;
}

export interface CareEvent {
  id: string;
  linkId: string;
  patientUserId: string;
  at: string;
  type: string;
  description: string;
}

// ---------- Row mappers ----------

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function toMedicine(r: Row): Medicine {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    strength: str(r.strength),
    form: r.form as MedicineForm,
    doseAmount: str(r.dose_amount),
    instructions: str(r.instructions),
    reason: str(r.reason),
    prescribedBy: str(r.prescribed_by),
    startDate: str(r.start_date),
    endDate: str(r.end_date),
    notes: str(r.notes),
    status: r.status as Medicine['status'],
    source: r.source as Medicine['source'],
    prescriptionId: str(r.prescription_id),
    activeSince: iso(r.active_since),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

export function toSchedule(r: Row): Schedule {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    medicineId: String(r.medicine_id),
    type: r.type as Schedule['type'],
    times: r.times as string[],
    frequency: r.frequency as Frequency,
    startDate: String(r.start_date),
    endDate: str(r.end_date),
    dueWindowMinutes: Number(r.due_window_minutes),
    activeFrom: iso(r.active_from),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

export function toDoseLogEntry(r: Row): DoseLogEntry {
  return {
    doseId: String(r.dose_id),
    medicineId: String(r.medicine_id),
    scheduleId: str(r.schedule_id),
    medicineName: String(r.medicine_name),
    strength: str(r.strength),
    doseAmount: str(r.dose_amount),
    scheduledAt: iso(r.scheduled_at),
    action: r.action as DoseLogEntry['action'],
    recordedAt: iso(r.recorded_at),
    recordedBy: {
      role: r.recorded_by_role as DoseRecorder['role'],
      userId: String(r.recorded_by_user_id),
      name: String(r.recorded_by_name),
    },
  };
}

export const toRecord = (e: DoseLogEntry): DoseRecord => ({ action: e.action, recordedAt: e.recordedAt, recordedBy: e.recordedBy });

export function toCareLink(r: Row): CareLink {
  return {
    id: String(r.id),
    patientUserId: String(r.patient_user_id),
    patientName: String(r.patient_name),
    caregiverName: String(r.caregiver_name),
    relationship: str(r.relationship),
    caregiverEmail: String(r.caregiver_email),
    caregiverUserId: str(r.caregiver_user_id),
    inviteCode: str(r.invite_code),
    inviteExpiresAt: iso(r.invite_expires_at),
    status: r.status as CareLinkStatus,
    permissions: r.permissions as CarePermissions,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    acceptedAt: isoOrNull(r.accepted_at),
    leaveRequestedAt: isoOrNull(r.leave_requested_at),
  };
}

export function toCareEvent(r: Row): CareEvent {
  return {
    id: String(r.id),
    linkId: String(r.link_id),
    patientUserId: String(r.patient_user_id),
    at: iso(r.at),
    type: String(r.type),
    description: String(r.description),
  };
}
