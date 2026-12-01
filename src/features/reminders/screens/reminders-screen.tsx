import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import {
  AppText,
  GlassButton,
  GlassCard,
  GlassHeader,
  ICON_SIZE,
  IconButton,
  NoticeBanner,
  Screen,
  SectionHeader,
  SegmentedControl,
  SettingsList,
} from '@/components/ui';
import { SwitchRow } from '@/components/ui/switch-row';
import { describeUpcoming } from '@/features/schedules/logic/describe-schedule';
import { radius, spacing, useAppTheme } from '@/theme';

import { FOLLOW_UP_OPTIONS, REMINDER_WINDOW_DAYS } from '../constants';
import { useReminders } from '../context/reminders-provider';
import { sendTestReminder } from '../services/notification-scheduler';

const UPCOMING_SHOWN = 5;

/** Reminder settings, permission status and the next planned reminders. */
export function RemindersScreen() {
  const { colors } = useAppTheme();
  const { settings, updateSettings, permission, exactAlarm, requestPermission, requestExactAlarm, planned, sync } =
    useReminders();
  const [testState, setTestState] = useState<'idle' | 'sent' | 'error'>('idle');
  const [now] = useState(() => new Date());
  const granted = permission.status === 'granted';

  const sendTest = async () => {
    try {
      await sendTestReminder();
      setTestState('sent');
    } catch {
      setTestState('error');
    }
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Reminders"
          subtitle="When Carevia reminds you"
          left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        />
      }>
      {/* Permission */}
      {permission.status === 'undetermined' ? (
        <GlassCard>
          <AppText variant="heading">Allow reminders</AppText>
          <AppText color="textSecondary">
            Carevia needs your permission to show reminders when it is time to take a medicine.
          </AppText>
          <GlassButton
            title="Allow notifications"
            icon={<Ionicons name="notifications-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={requestPermission}
          />
        </GlassCard>
      ) : null}
      {permission.status === 'denied' ? (
        <GlassCard>
          <NoticeBanner
            tone="warning"
            title="Notifications are turned off"
            message="Carevia cannot remind you until notifications are allowed for Carevia in your phone's settings."
          />
          {permission.canAskAgain ? (
            <GlassButton title="Allow notifications" onPress={requestPermission} />
          ) : (
            <GlassButton title="Open phone settings" onPress={() => Linking.openSettings()} />
          )}
        </GlassCard>
      ) : null}

      {/* Settings */}
      <GlassCard>
        <SettingsList>
          <SwitchRow
            label="Medicine reminders"
            description="Remind me when it is time to take a medicine."
            value={settings.enabled}
            onChange={(enabled) => updateSettings({ enabled })}
          />
          <SwitchRow
            label="Show medicine names"
            description="Off: reminders only say it is time for your medicine, so others cannot see your medicines on your lock screen."
            value={settings.showMedicineNames}
            disabled={!settings.enabled}
            onChange={(showMedicineNames) => updateSettings({ showMedicineNames })}
          />
          <SwitchRow
            label="Remind me again"
            description="A second reminder if I have not marked the dose as taken or skipped."
            value={settings.followUpEnabled}
            disabled={!settings.enabled}
            onChange={(followUpEnabled) => updateSettings({ followUpEnabled })}
          />
        </SettingsList>
        {settings.enabled && settings.followUpEnabled ? (
          <View style={styles.followUp}>
            <AppText variant="label">Second reminder after</AppText>
            <SegmentedControl
              accessibilityLabel="Second reminder after"
              options={FOLLOW_UP_OPTIONS}
              value={String(settings.followUpMinutes) as (typeof FOLLOW_UP_OPTIONS)[number]['value']}
              onChange={(v) => updateSettings({ followUpMinutes: Number(v) })}
            />
            <AppText variant="caption" color="textSecondary">
              Only sent while the dose is still due, before it counts as missed.
            </AppText>
          </View>
        ) : null}
      </GlassCard>

      {/* Android exact timing */}
      {granted && settings.enabled && exactAlarm && !exactAlarm.granted ? (
        <GlassCard>
          <NoticeBanner
            tone="info"
            title="Reminders may be a few minutes late"
            message="Your phone may delay reminders to save battery. Allow “Alarms & reminders” for Carevia so they arrive on time."
          />
          <GlassButton title="Allow on-time reminders" variant="secondary" size="sm" onPress={requestExactAlarm} />
        </GlassCard>
      ) : null}

      {/* Upcoming */}
      <GlassCard>
        <SectionHeader title="Coming up" />
        {!settings.enabled ? (
          <AppText color="textSecondary">Reminders are turned off.</AppText>
        ) : planned.length === 0 ? (
          <AppText color="textSecondary">
            No reminders planned. Reminders come from the times you set in each medicine&apos;s schedule.
          </AppText>
        ) : (
          planned.slice(0, UPCOMING_SHOWN).map((r) => (
            <View key={r.id} style={styles.upcomingRow} accessible>
              <View style={[styles.upcomingIcon, { backgroundColor: colors.primarySoft }]}>
                <Ionicons
                  name={r.kind === 'dose' ? 'alarm-outline' : 'refresh-outline'}
                  size={ICON_SIZE.md}
                  color={colors.primary}
                />
              </View>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{describeUpcoming(r.fireAt, now)}</AppText>
                <AppText variant="caption" color="textSecondary">
                  {r.kind === 'dose'
                    ? `${r.doseIds.length} ${r.doseIds.length === 1 ? 'medicine' : 'medicines'}`
                    : 'Second reminder, if not marked yet'}
                </AppText>
              </View>
            </View>
          ))
        )}
        {sync.state === 'error' ? <NoticeBanner tone="danger" message={sync.message} /> : null}
        {settings.enabled && granted && sync.state === 'done' ? (
          <AppText variant="caption" color="textSecondary">
            {sync.count} {sync.count === 1 ? 'reminder is' : 'reminders are'} set on this phone for the next{' '}
            {REMINDER_WINDOW_DAYS} days.
          </AppText>
        ) : null}
      </GlassCard>

      {granted ? (
        <GlassCard>
          <AppText variant="heading">Test a reminder</AppText>
          <AppText color="textSecondary">Sends a sample reminder in about 5 seconds.</AppText>
          <GlassButton
            title="Send a test reminder"
            variant="secondary"
            size="sm"
            icon={<Ionicons name="paper-plane-outline" size={ICON_SIZE.sm} color={colors.primary} />}
            onPress={sendTest}
          />
          {testState === 'sent' ? (
            <NoticeBanner tone="success" message="Test reminder on its way. You can leave the app to see it." />
          ) : null}
          {testState === 'error' ? <NoticeBanner tone="danger" message="The test reminder could not be sent." /> : null}
        </GlassCard>
      ) : null}

      <NoticeBanner
        tone="info"
        title="Good to know"
        message={`A reminder is only a reminder: a dose counts as taken only when you mark it in Carevia. Reminders are planned ${REMINDER_WINDOW_DAYS} days ahead, so open Carevia at least once a week to keep them coming.`}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  upcomingIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followUp: {
    gap: spacing.sm,
  },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
});
