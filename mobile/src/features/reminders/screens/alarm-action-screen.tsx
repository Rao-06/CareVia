import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassCard, ICON_SIZE, Screen } from '@/components/ui';
import { spacing, useAppTheme } from '@/theme';

import type { ReminderDoseAction } from '../logic/reminder-actions';
import { queueReminderAction } from '../services/reminder-action-queue';
import { ringingAlarm } from '../services/ringing-alarm';

type Params = { action?: string; id?: string; doseIds?: string; doseTime?: string; title?: string; body?: string };

/** The dose answer an alarm link carries, or null (a test alarm, or a link without doses). */
function doseAnswer(params: Params, action: 'taken' | 'skipped'): ReminderDoseAction | null {
  const ids = (params.doseIds ?? '').split(',').filter(Boolean);
  if (!params.id || ids.length === 0 || !params.doseTime || Number.isNaN(Date.parse(params.doseTime))) return null;
  return { notificationId: `alarm:${params.id}`, action, doseIds: ids, doseTime: params.doseTime };
}

/**
 * Carevia's ringing alarm opens this link (carevia://alarm-action?...).
 * - Taken / Skip on the notification: recorded straight away (by the
 *   reminders provider, as for a reminder's buttons), then Home.
 * - A tap on the alarm (or the alarm opening over the lock screen): this
 *   screen asks Taken or Skip. The alarm keeps ringing until one is chosen.
 * Nothing is recorded without the patient choosing it.
 */
export function AlarmActionScreen() {
  const { colors } = useAppTheme();
  const params = useLocalSearchParams<Params>();
  const { action, id } = params;
  const answerNow = action === 'taken' || action === 'skipped';

  // Buttons on the notification: record the choice and go Home.
  useEffect(() => {
    if (!answerNow) return;
    if (id) ringingAlarm?.stop(id).catch(() => undefined);
    const answer = doseAnswer(params, action);
    if (answer) queueReminderAction(answer);
    router.replace('/');
  }, [answerNow, action, id, params]);

  if (answerNow) return null;

  const answer = (choice: 'taken' | 'skipped' | null) => {
    if (id) ringingAlarm?.stop(id).catch(() => undefined);
    const dose = choice ? doseAnswer(params, choice) : null;
    if (dose) queueReminderAction(dose);
    router.replace('/');
  };

  const hasDoses = doseAnswer(params, 'taken') !== null;

  return (
    <Screen>
      <GlassCard>
        <View style={styles.block}>
          <Ionicons name="alarm-outline" size={ICON_SIZE.lg} color={colors.primary} />
          <AppText variant="title">{params.title || 'Medicine reminder'}</AppText>
          {params.body ? <AppText>{params.body}</AppText> : null}
          {hasDoses ? (
            <>
              <AppText variant="bodyStrong">Did you take it?</AppText>
              <GlassButton
                title="Taken"
                icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                onPress={() => answer('taken')}
              />
              <GlassButton title="Skip this dose" variant="outline" onPress={() => answer('skipped')} />
              <GlassButton title="Decide later" variant="ghost" onPress={() => answer(null)} />
            </>
          ) : (
            <GlassButton title="Stop alarm" onPress={() => answer(null)} />
          )}
        </View>
      </GlassCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.md,
    alignItems: 'stretch',
  },
});
