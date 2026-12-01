import type { ThemeColors } from './colors';

/**
 * Visual tokens for medication-dose states. The data model for doses is built
 * later (Medication Scheduling / History); this only fixes how each state looks
 * so every screen shows status consistently.
 *
 * "taken" means the patient (or an authorised caregiver) marked the dose as
 * taken. A delivered reminder alone must never produce this state.
 */
export type DoseStatus = 'upcoming' | 'due' | 'taken' | 'missed' | 'skipped';

export interface StatusStyle {
  label: string;
  /** Text and icon colour (AA readable on `background`). */
  foreground: string;
  background: string;
  /** Bright accent for timeline dots and progress segments (not for text). */
  accent: string;
}

export function getStatusStyle(status: DoseStatus, colors: ThemeColors): StatusStyle {
  switch (status) {
    case 'upcoming':
      return {
        label: 'Upcoming',
        foreground: colors.primary,
        background: colors.primarySoft,
        accent: colors.emerald,
      };
    case 'due':
      return {
        label: 'Due now',
        foreground: colors.warning,
        background: colors.warningSoft,
        accent: colors.warningAccent,
      };
    case 'taken':
      return {
        label: 'Taken',
        foreground: colors.success,
        background: colors.successSoft,
        accent: colors.successAccent,
      };
    case 'missed':
      return {
        label: 'Missed',
        foreground: colors.danger,
        background: colors.dangerSoft,
        accent: colors.dangerAccent,
      };
    case 'skipped':
      return {
        label: 'Skipped',
        foreground: colors.textSecondary,
        background: colors.surfaceMuted,
        accent: colors.textPlaceholder,
      };
  }
}
