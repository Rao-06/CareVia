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
  type IconName,
  NoticeBanner,
  Screen,
  SectionHeader,
  SegmentedControl,
  SettingsList,
} from '@/components/ui';
import { SwitchRow } from '@/components/ui/switch-row';
import { openCallScreen } from '@/features/call-reminder/logic/open-call-screen';
import { PlanBadge } from '@/features/plan/components/plan-badge';
import { PremiumRequiredNotice } from '@/features/plan/components/premium-required-notice';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { usePlan } from '@/features/plan/context/plan-provider';
import { describeUpcoming } from '@/features/schedules/logic/describe-schedule';
import { radius, spacing, useAppTheme } from '@/theme';

import { EmailRemindersCard } from '../components/email-reminders-card';
import { FOLLOW_UP_OPTIONS, REMINDER_WINDOW_DAYS } from '../constants';
import { useReminders } from '../context/reminders-provider';
import { describeNotificationError, sendTestReminder } from '../services/notification-scheduler';
import { canRingAlarms } from '../services/ringing-alarm';

const UPCOMING_SHOWN = 5;

/**
 * Plain facts about reminders. Keep these true to the code: reminders are
 * local notifications planned on this phone, never sent from a server.
 */
const HOW_IT_WORKS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'phone-portrait-outline',
    title: 'Set on this phone only',
    text: 'Carevia sets reminders on this phone. They are not sent from a server, so they do not appear on other phones or for your caregivers. Reminder emails, if you turn them on, come from Carevia’s server.',
  },
  {
    icon: 'sync-outline',
    title: 'Kept up to date',
    text: 'When you change a schedule, stop or delete a medicine, or mark a dose, Carevia updates the reminders on this phone straight away.',
  },
  {
    icon: 'calendar-outline',
    title: `Planned ${REMINDER_WINDOW_DAYS} days ahead`,
    text: `Open Carevia at least once every ${REMINDER_WINDOW_DAYS} days to keep reminders coming.`,
  },
  {
    icon: 'timer-outline',
    title: 'When a dose counts as missed',
    text: 'If a dose is not marked as taken or skipped within the time chosen in its schedule (30 minutes to 4 hours), it shows as missed. The second reminder only comes before that.',
  },
  {
    icon: 'checkmark-circle-outline',
    title: 'Taken and Skip buttons',
    text: 'Each reminder has Taken and Skip buttons. Pressing one opens Carevia for a moment and marks that dose. Tapping the reminder itself only opens Carevia; it never marks anything.',
  },
  {
    icon: 'battery-half-outline',
    title: 'Check it on your phone',
    text: 'Some phones hold back reminders to save battery when an app is closed. Send a test reminder, leave Carevia straight away, and check that it arrives.',
  },
];

/** Reminder settings, permission status and the next planned reminders. */
export function RemindersScreen() {
  const { colors } = useAppTheme();
  const { settings, updateSettings, permission, exactAlarm, requestPermission, requestExactAlarm, planned, sync } =
    useReminders();
  const [testState, setTestState] = useState<'idle' | 'sent' | 'error'>('idle');
  const [testError, setTestError] = useState<string | null>(null);
  const [testAlarmProblem, setTestAlarmProblem] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const granted = permission.status === 'granted';
  const { can, plansEnabled } = usePlan();
  const callsAllowed = can('callReminders');
  // Caregiver accounts have no plans, so no Premium call reminders either.
  const caregiver = isCaregiverAccount(useAuth().session?.user);

  const sendTest = async () => {
    try {
      setTestAlarmProblem(await sendTestReminder({ alarm: settings.alarmSound }));
      setTestError(null);
      setTestState('sent');
    } catch (error) {
      const reason = describeNotificationError(error);
      console.warn(`[carevia] test reminder failed: ${reason}`);
      setTestError(reason);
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
          <SwitchRow
            label="Alarm sound"
            description={
              canRingAlarms
                ? "Ring like an alarm clock: rings at your phone's alarm volume and keeps ringing until you press Taken, Skip or Stop (at most 10 minutes)."
                : "Ring like an alarm: plays at your phone's alarm volume and stays until you press Taken or Skip. A ringing alarm that repeats needs the Carevia app (not Expo Go)."
            }
            value={settings.alarmSound}
            disabled={!settings.enabled}
            onChange={(alarmSound) => updateSettings({ alarmSound })}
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

      {/* Server: reminder emails (only with a Carevia server) */}
      <EmailRemindersCard />

      {/* Premium: simulated call reminder (demo). Not for caregiver accounts. */}
      {caregiver ? null : (
      <GlassCard>
        <View style={styles.titleRow}>
          <AppText variant="heading" style={styles.flex}>
            Call reminders
          </AppText>
          {plansEnabled ? <PlanBadge code="premium" /> : null}
        </View>
        <AppText variant="caption" color="textSecondary">
          DEMO · SIMULATED. Carevia shows a call screen inside the app. It does not make real phone calls.
        </AppText>
        {callsAllowed ? (
          <>
            <SettingsList>
              <SwitchRow
                label="Ring like a call (demo)"
                description="When a dose reminder arrives while Carevia is open, or when you tap the reminder, Carevia shows a simulated call. Answering never marks a dose as taken."
                value={settings.demoCallEnabled}
                disabled={!settings.enabled}
                onChange={(demoCallEnabled) => updateSettings({ demoCallEnabled })}
              />
            </SettingsList>
            <GlassButton
              title="Try a demo call"
              variant="secondary"
              size="sm"
              icon={<Ionicons name="call-outline" size={ICON_SIZE.sm} color={colors.primary} />}
              onPress={() => openCallScreen(null)}
            />
          </>
        ) : (
          <PremiumRequiredNotice message="Call reminders are a Premium feature. Your normal reminders keep working on every plan." />
        )}
      </GlassCard>
      )}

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
        {sync.state === 'done' && sync.alarmProblem ? (
          <NoticeBanner
            tone="warning"
            message={`Alarm sound could not be set up on this phone, so your reminders use the normal sound. Reason: ${sync.alarmProblem}`}
          />
        ) : null}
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
          <AppText color="textSecondary">
            Sends a sample {settings.alarmSound ? 'alarm' : 'reminder'} in about 5 seconds.
          </AppText>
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
          {testState === 'sent' && testAlarmProblem ? (
            <NoticeBanner
              tone="warning"
              message={`Alarm sound could not be set up on this phone, so a normal reminder was sent instead. Reason: ${testAlarmProblem}`}
            />
          ) : null}
          {testState === 'error' ? (
            <NoticeBanner tone="danger" message={`The test reminder could not be sent. Reason: ${testError ?? 'unknown'}`} />
          ) : null}
        </GlassCard>
      ) : null}

      <GlassCard>
        <SectionHeader title="How reminders work" />
        {HOW_IT_WORKS.map((item) => (
          <View key={item.title} style={styles.howRow}>
            <Ionicons name={item.icon} size={ICON_SIZE.md} color={colors.primary} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{item.title}</AppText>
              <AppText variant="caption" color="textSecondary">
                {item.text}
              </AppText>
            </View>
          </View>
        ))}
      </GlassCard>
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  howRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
});
