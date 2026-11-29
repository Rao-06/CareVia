import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';

import { AppText, GlassButton, GlassCard, ICON_SIZE, InfoRow } from '@/components/ui';
import type { Medicine } from '@/features/medicines/types';
import { useAppTheme } from '@/theme';

import {
  describeDateRange,
  describeDueWindow,
  describeFrequency,
  describeTimes,
  describeUpcoming,
} from '../logic/describe-schedule';
import { nextDoseTimes } from '../logic/generate-doses';
import type { MedicationSchedule } from '../types';

export interface ScheduleSummaryCardProps {
  medicine: Medicine;
  schedule: MedicationSchedule | undefined;
}

/** "Schedule" section on the medicine detail screen, with a button to set it up or edit it. */
export function ScheduleSummaryCard({ medicine, schedule }: ScheduleSummaryCardProps) {
  const { colors } = useAppTheme();
  const [now] = useState(() => new Date());
  const open = () =>
    router.push({
      pathname: '/medicine/[id]/schedule',
      params: { id: medicine.id },
    });
  const stopped = medicine.status === 'stopped';

  if (!schedule) {
    return (
      <GlassCard>
        <AppText variant="heading">Schedule</AppText>
        <AppText color="textSecondary">
          {stopped
            ? 'This medicine is marked as stopped.'
            : 'No times set yet. Add the times from your prescription so Carevia can track your doses.'}
        </AppText>
        {!stopped ? (
          <GlassButton
            title="Set up schedule"
            icon={<Ionicons name="alarm-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={open}
          />
        ) : null}
      </GlassCard>
    );
  }

  const next = !stopped ? nextDoseTimes(schedule, now, 1)[0] : undefined;

  return (
    <GlassCard>
      <AppText variant="heading">Schedule</AppText>
      {schedule.type === 'as_needed' ? (
        <InfoRow icon="hand-left-outline" label="When" value="Only when needed, as your prescription says" />
      ) : (
        <>
          <InfoRow icon="time-outline" label="Times" value={describeTimes(schedule.times)} />
          <InfoRow icon="repeat-outline" label="How often" value={describeFrequency(schedule)} />
          <InfoRow
            icon="hourglass-outline"
            label="Counts as missed after"
            value={describeDueWindow(schedule.dueWindowMinutes)}
          />
          {next ? <InfoRow icon="alarm-outline" label="Next dose" value={describeUpcoming(next, now)} /> : null}
        </>
      )}
      <InfoRow icon="calendar-outline" label="Dates" value={describeDateRange(schedule)} />
      {stopped ? (
        <AppText variant="caption" color="textSecondary">
          No doses are planned while this medicine is marked as stopped.
        </AppText>
      ) : null}
      <GlassButton
        size="sm"
        title="Edit schedule"
        variant="outline"
        icon={<Ionicons name="create-outline" size={ICON_SIZE.md} color={colors.primary} />}
        onPress={open}
      />
    </GlassCard>
  );
}
