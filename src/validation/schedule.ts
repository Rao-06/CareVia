import { MAX_INTERVAL_DAYS, MAX_TIMES_PER_DAY, MIN_INTERVAL_DAYS } from '@/features/schedules/constants';
import type { ScheduleInput, ScheduleType, Weekday } from '@/features/schedules/types';
import { isValidIsoDate } from '@/utils/date';
import { isValidTimeOfDay, normaliseTimes } from '@/utils/time';

import { compactErrors, type FieldErrors } from './rules';

export type FrequencyKind = 'daily' | 'weekdays' | 'interval';

export interface ScheduleFormValues {
  type: ScheduleType;
  times: string[];
  frequencyKind: FrequencyKind;
  weekdays: Weekday[];
  everyDays: number;
  startDate: string | null;
  endDate: string | null;
  dueWindowMinutes: number;
}

export function validateScheduleForm(values: ScheduleFormValues): FieldErrors<ScheduleFormValues> {
  const fixed = values.type === 'fixed';

  let times: string | null = null;
  if (fixed) {
    if (values.times.length === 0) times = 'Please add at least one time.';
    else if (values.times.length > MAX_TIMES_PER_DAY) times = `Please add no more than ${MAX_TIMES_PER_DAY} times.`;
    else if (!values.times.every(isValidTimeOfDay)) times = 'One of the times is not valid.';
  }

  let startDate: string | null = null;
  if (!values.startDate) startDate = 'Please choose a start date.';
  else if (!isValidIsoDate(values.startDate)) startDate = 'Please choose a valid date.';

  let endDate: string | null = null;
  if (values.endDate && values.startDate && values.endDate < values.startDate) {
    endDate = 'The end date cannot be before the start date.';
  }

  return compactErrors<ScheduleFormValues>({
    type: null,
    times,
    frequencyKind: null,
    weekdays:
      fixed && values.frequencyKind === 'weekdays' && values.weekdays.length === 0
        ? 'Please choose at least one day.'
        : null,
    everyDays:
      fixed &&
      values.frequencyKind === 'interval' &&
      (values.everyDays < MIN_INTERVAL_DAYS || values.everyDays > MAX_INTERVAL_DAYS)
        ? `Choose between ${MIN_INTERVAL_DAYS} and ${MAX_INTERVAL_DAYS} days.`
        : null,
    startDate,
    endDate,
    dueWindowMinutes: null,
  });
}

/** Form values -> ScheduleInput. Call only after validation passed. */
export function toScheduleInput(values: ScheduleFormValues): ScheduleInput {
  const fixed = values.type === 'fixed';
  return {
    type: values.type,
    times: fixed ? normaliseTimes(values.times) : [],
    frequency:
      !fixed || values.frequencyKind === 'daily'
        ? { kind: 'daily' }
        : values.frequencyKind === 'weekdays'
          ? { kind: 'weekdays', days: [...values.weekdays].sort() }
          : { kind: 'interval', everyDays: values.everyDays },
    startDate: values.startDate ?? '',
    endDate: values.endDate,
    dueWindowMinutes: values.dueWindowMinutes,
  };
}
