/**
 * Which feature modules are built. Quick actions and tabs check this before
 * navigating, so nothing leads to a fake or half-built screen. Flip a flag to
 * true when the module is implemented and its route exists.
 */
export const FEATURES = {
  medicines: true, // Module 4 — Medicine Management
  prescriptions: true, // Module 5 — Prescription Management and AI OCR
  reminders: true, // Module 7 — Medication Reminders
  caregivers: true, // Module 8 — Caregiver Management
  history: true, // Module 9 — Medication History
} as const;

export type FeatureKey = keyof typeof FEATURES;
