import { apiRequest } from '@/services/api';

import type { DoseLogEntry, DoseLogService, MedicationSchedule, ScheduleService } from '../types';

/** Medicine schedules stored on the Carevia backend. */
export const apiScheduleService: ScheduleService = {
  mode: 'backend',

  list() {
    return apiRequest<MedicationSchedule[]>('GET', '/schedules');
  },

  save(_userId, medicineId, input) {
    return apiRequest<MedicationSchedule>('PUT', `/medicines/${encodeURIComponent(medicineId)}/schedule`, {
      json: input,
    });
  },

  async removeForMedicine(_userId, medicineId) {
    await apiRequest<void>('DELETE', `/medicines/${encodeURIComponent(medicineId)}/schedule`);
  },
};

/**
 * Taken / skipped records on the Carevia backend. The server sets who made
 * the record and when; a dose cannot be marked before its planned time.
 */
export const apiDoseLogService: DoseLogService = {
  list() {
    return apiRequest<DoseLogEntry[]>('GET', '/dose-log');
  },

  record(_userId, entry) {
    const { medicineId, scheduleId, medicineName, strength, doseAmount, scheduledAt, action } = entry;
    return apiRequest<DoseLogEntry>('PUT', `/dose-log/${encodeURIComponent(entry.doseId)}`, {
      json: {
        medicineId,
        scheduleId,
        medicineName,
        strength,
        doseAmount,
        scheduledAt,
        action,
      },
    });
  },

  async clear(_userId, doseId) {
    await apiRequest<void>('DELETE', `/dose-log/${encodeURIComponent(doseId)}`);
  },
};
