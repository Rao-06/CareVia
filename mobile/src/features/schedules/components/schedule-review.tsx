import { StyleSheet, View } from 'react-native';

import { AppText, InfoRow } from '@/components/ui';
import { courseLength } from '@/features/medicines/utils/course';
import { spacing } from '@/theme';

import { describeDateRange, describeDueWindow, describeFrequency, describeUpcoming } from '../logic/describe-schedule';
import { nextDoseTimes } from '../logic/generate-doses';
import { describeTimesByPeriod } from '../logic/time-of-day';
import type { ScheduleInput } from '../types';

export interface ScheduleReviewProps {
  medicineName: string;
  input: ScheduleInput;
  now: Date;
}

/** What will be saved, in plain words, so the patient can check it against the prescription first. */
export function ScheduleReview({ medicineName, input, now }: ScheduleReviewProps) {
  const fixed = input.type === 'fixed';
  const next = fixed ? nextDoseTimes(input, now, 3) : [];
  const length = input.endDate ? courseLength(input.startDate, input.endDate) : null;

  return (
    <View style={styles.container}>
      <AppText color="textSecondary">Please check this matches your prescription for {medicineName}.</AppText>
      {fixed ? (
        <>
          {describeTimesByPeriod(input.times).map((p) => (
            <InfoRow key={p.key} icon={p.icon} label={p.label} value={p.times} />
          ))}
          <InfoRow icon="repeat-outline" label="Which days" value={describeFrequency(input)} />
        </>
      ) : (
        <InfoRow
          icon="hand-left-outline"
          label="How"
          value="Only when needed. No planned doses, reminders or missed doses."
        />
      )}
      <InfoRow icon="calendar-outline" label="Dates" value={describeDateRange(input)} />
      {length !== null ? (
        <InfoRow icon="hourglass-outline" label="Length" value={`${length} ${length === 1 ? 'day' : 'days'}`} />
      ) : null}
      {fixed ? (
        <>
          <InfoRow icon="timer-outline" label="Counts as missed after" value={describeDueWindow(input.dueWindowMinutes)} />
          <InfoRow
            icon="alarm-outline"
            label="Next doses"
            value={next.length > 0 ? next.map((at) => describeUpcoming(at, now)).join('\n') : 'None in these dates'}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
});
