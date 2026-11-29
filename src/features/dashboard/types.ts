import type { AuthUser } from '@/features/auth/types';
import type { ScheduledDose } from '@/types/dose';

export interface TodayData {
  /** How many medicines the patient is currently taking. */
  medicineCount: number;
  /** How many of those have a set-times schedule. */
  scheduledMedicineCount: number;
  /** Doses scheduled for the requested day. */
  doses: ScheduledDose[];
}

/**
 * A source of dashboard data for a given day. Used by the development sample
 * data; real data is assembled in useTodayDashboard from the medicine list
 * (and, from Module 6, medicine schedules).
 */
export interface DashboardDataSource {
  getToday(user: AuthUser, day: Date): Promise<TodayData>;
}
