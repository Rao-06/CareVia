import type { CarePermissionKey, CarePermissions } from './types';

export const INVITE_VALID_DAYS = 7;
export const INVITE_CODE_LENGTH = 6;
/** No 0/O or 1/I/L, so codes are easy to read aloud and type. */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Least access by default: viewing only. The patient turns on more if they want. */
export const DEFAULT_CARE_PERMISSIONS: CarePermissions = {
  viewMedicines: true,
  viewTodayDoses: true,
  recordDoses: false,
  viewHealthInfo: false,
};

export const PERMISSION_INFO: Record<CarePermissionKey, { label: string; description: string }> = {
  viewMedicines: {
    label: 'See my medicines and prescriptions',
    description: 'My medicine list with the times I take them, and my prescriptions. They cannot change them.',
  },
  viewTodayDoses: {
    label: "See today's doses",
    description: 'Which medicines are due today, at what time, and whether they were taken, skipped or missed.',
  },
  recordDoses: {
    label: 'Mark doses for me',
    description: 'Mark my doses as taken or skipped, for example when they help me take them.',
  },
  viewHealthInfo: {
    label: 'See my health information',
    description: 'Blood group, allergies and health notes from my profile.',
  },
};

export const PERMISSION_ORDER: CarePermissionKey[] = [
  'viewMedicines',
  'viewTodayDoses',
  'recordDoses',
  'viewHealthInfo',
];

export const RELATIONSHIP_OPTIONS = [
  { value: 'Family member', label: 'Family member' },
  { value: 'Friend', label: 'Friend' },
  { value: 'Professional carer', label: 'Professional carer' },
  { value: 'Other', label: 'Other' },
] as const;

export const STATUS_LABELS = {
  pending: 'Invitation sent',
  active: 'Has access',
  declined: 'Declined',
  revoked: 'Access removed',
  left: 'Stopped helping',
  cancelled: 'Invitation cancelled',
  expired: 'Invitation expired',
} as const;
