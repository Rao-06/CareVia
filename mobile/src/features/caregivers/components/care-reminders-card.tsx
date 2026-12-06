import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassCard, ICON_SIZE } from '@/components/ui';
import { EmailRemindersCard } from '@/features/reminders/components/email-reminders-card';
import { useReminders } from '@/features/reminders/context/reminders-provider';
import { describeUpcoming } from '@/features/schedules/logic/describe-schedule';
import { radius, spacing, useAppTheme } from '@/theme';

/**
 * Caregiver Home: are reminders for the person's medicines working on this
 * phone, and when is the next one. Asks for notification permission once,
 * since a caregiver account exists to get these reminders.
 */
export function CareRemindersCard({ personName }: { personName: string }) {
  const { colors } = useAppTheme();
  const { settings, updateSettings, permission, requestPermission, planned } = useReminders();
  const first = personName.split(' ')[0] || personName;
  const asked = useRef(false);

  // First visit: ask straight away (Android shows its own "Allow notifications?" question).
  useEffect(() => {
    if (permission.status === 'undetermined' && !asked.current) {
      asked.current = true;
      void requestPermission();
    }
  }, [permission.status, requestPermission]);

  const next = planned.find((r) => r.kind === 'dose');
  const working = permission.status === 'granted' && settings.enabled;

  let status: { icon: 'notifications' | 'notifications-off'; tone: 'ok' | 'off'; title: string; text: string };
  if (permission.status === 'denied') {
    status = {
      icon: 'notifications-off',
      tone: 'off',
      title: 'Notifications are blocked',
      text: `Allow notifications for Carevia so this phone can remind you at ${first}'s medicine times.`,
    };
  } else if (permission.status !== 'granted') {
    status = { icon: 'notifications-off', tone: 'off', title: 'Allow reminders', text: `Carevia needs permission to remind you at ${first}'s medicine times.` };
  } else if (!settings.enabled) {
    status = { icon: 'notifications-off', tone: 'off', title: 'Reminders are off', text: `You won't be reminded at ${first}'s medicine times.` };
  } else if (next) {
    status = {
      icon: 'notifications',
      tone: 'ok',
      title: `Next: ${describeUpcoming(next.fireAt, new Date())}`,
      text: `This phone reminds you at each of ${first}'s dose times. New medicines and times are picked up when Carevia is open.`,
    };
  } else {
    status = {
      icon: 'notifications',
      tone: 'ok',
      title: 'Reminders are on',
      text: `No upcoming doses: ${first} has no medicine times set for the next 7 days, or doses are not shared with you.`,
    };
  }

  return (
    <>
      <GlassCard>
        <AppText variant="heading">Reminders for {first}</AppText>
        <View style={[styles.status, { backgroundColor: status.tone === 'ok' ? colors.primarySoft : colors.surfaceMuted }]}>
          <Ionicons name={status.icon} size={ICON_SIZE.md} color={status.tone === 'ok' ? colors.primary : colors.textSecondary} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{status.title}</AppText>
            <AppText variant="caption" color="textSecondary">
              {status.text}
            </AppText>
          </View>
        </View>
        {permission.status === 'denied' ? (
          permission.canAskAgain ? (
            <GlassButton title="Allow notifications" onPress={requestPermission} />
          ) : (
            <GlassButton title="Open phone settings" onPress={() => Linking.openSettings()} />
          )
        ) : permission.status !== 'granted' ? (
          <GlassButton title="Allow notifications" onPress={requestPermission} />
        ) : !settings.enabled ? (
          <GlassButton title="Turn reminders on" onPress={() => updateSettings({ enabled: true })} />
        ) : null}
        <GlassButton
          size="sm"
          title={working ? 'Sound, alarm and more' : 'Reminder settings'}
          variant="ghost"
          icon={<Ionicons name="options-outline" size={ICON_SIZE.sm} color={colors.primary} />}
          onPress={() => router.push('/reminders')}
        />
      </GlassCard>
      {/* From the server: works even when this phone is off or Carevia is closed. */}
      <EmailRemindersCard />
    </>
  );
}

const styles = StyleSheet.create({
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
});
