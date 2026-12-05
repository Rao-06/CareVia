import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, ScrollView, StyleSheet, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, GlassButton, GlassHeader, IconButton, LoadingState, Screen } from '@/components/ui';
import { APP_CONFIG } from '@/config';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { PremiumRequiredNotice } from '@/features/plan/components/premium-required-notice';
import { usePlan } from '@/features/plan/context/plan-provider';
import { useReminders } from '@/features/reminders/context/reminders-provider';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';
import { fontFamily, radius, spacing, useAppTheme } from '@/theme';
import { formatTime } from '@/utils/date';

import { CALL_CHANNEL, RING_TIMEOUT_MS, callScript, formatCallDuration } from '../logic/call-reminder';
import { setCallScreenShowing } from '../logic/open-call-screen';

type Phase = 'ringing' | 'connected' | 'ended';
type EndReason = 'declined' | 'hung_up' | 'no_answer';

const RING_PATTERN = [0, 900, 1100];
const BUTTON_SIZE = 72;

/**
 * Premium DEMO call reminder: a simulated incoming call inside Carevia.
 * No phone call is placed, nothing is sent anywhere, and answering never marks
 * a dose. Opened from a dose reminder (`at` = the dose time) or from
 * "Try a demo call" on the Reminders screen.
 */
export function DemoCallScreen() {
  const { at } = useLocalSearchParams<{ at?: string }>();
  const plan = usePlan();

  // The opener sets this before navigating; keep it set while the screen is up.
  useEffect(() => {
    setCallScreenShowing(true);
    return () => setCallScreenShowing(false);
  }, []);

  if (plan.state.status === 'loading') {
    return (
      <Screen header={<Header />}>
        <LoadingState message="Checking your plan…" />
      </Screen>
    );
  }
  if (!plan.can('callReminders')) {
    return (
      <Screen header={<Header />}>
        <PremiumRequiredNotice message="Call reminders are a Premium feature. Your normal reminders keep working on every plan." />
        <GlassButton title="Go back" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }
  return <DemoCall at={typeof at === 'string' && at ? at : null} />;
}

function Header() {
  return (
    <GlassHeader
      title="Call reminder"
      subtitle="Demo"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );
}

function DemoCall({ at }: { at: string | null }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { medicines } = useMedicines();
  const { schedules, records } = useSchedules();
  const { settings, planned } = useReminders();
  const [phase, setPhase] = useState<Phase>('ringing');
  const [endReason, setEndReason] = useState<EndReason | null>(null);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Which doses: the reminder's time, or for "Try a demo call" the next planned dose.
  const doseTime = at ?? planned.find((r) => r.kind === 'dose')?.doseTime ?? null;
  const script = useMemo(() => {
    const pending = doseTime
      ? dosesForDay(new Date(doseTime), schedules, new Map(medicines.map((m) => [m.id, m])), records).filter(
          (d) => d.scheduledAt === doseTime && !d.record,
        )
      : [];
    return callScript({
      time: doseTime ? formatTime(new Date(doseTime)) : null,
      pending,
      showMedicineNames: settings.showMedicineNames,
    });
  }, [doseTime, schedules, medicines, records, settings.showMedicineNames]);

  // Ringing: vibrate like a call and stop after a while if not answered.
  useEffect(() => {
    if (phase !== 'ringing') return;
    Vibration.vibrate(RING_PATTERN, true);
    const timeout = setTimeout(() => {
      setEndReason('no_answer');
      setPhase('ended');
    }, RING_TIMEOUT_MS);
    return () => {
      clearTimeout(timeout);
      Vibration.cancel();
    };
  }, [phase]);

  // Connected: call timer.
  useEffect(() => {
    if (phase !== 'connected') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  // Pulsing ring around the caller while ringing (skipped with Reduce Motion).
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (phase !== 'ringing') return;
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled || reduce) return;
        loop = Animated.loop(
          Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        );
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
      pulse.setValue(0);
    };
  }, [phase, pulse]);
  const ringStyle = {
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
  };

  const accept = () => {
    const t = Date.now();
    setConnectedAt(t);
    setNow(t);
    setPhase('connected');
  };
  const end = (reason: EndReason) => {
    setEndReason(reason);
    setPhase('ended');
  };

  const status =
    phase === 'ringing'
      ? 'Incoming demo call…'
      : phase === 'connected'
        ? `Connected (demo) · ${formatCallDuration(((connectedAt ? now - connectedAt : 0) / 1000) | 0)}`
        : endReason === 'declined'
          ? 'Call declined'
          : endReason === 'no_answer'
            ? 'No answer'
            : 'Call ended';

  const white = colors.onPrimary;
  const faded = 'rgba(255, 255, 255, 0.78)';

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.primaryDeep,
          paddingTop: insets.top + spacing.lg,
          paddingBottom: insets.bottom + spacing.lg,
        },
      ]}>
      <StatusBar style="light" />

      <View style={styles.demoTag} accessibilityRole="text" accessibilityLabel="Demo. Simulated call, not a real phone call.">
        <Ionicons name="flask-outline" size={14} color={white} />
        <AppText variant="label" style={[styles.demoText, { color: white }]}>
          DEMO · SIMULATED CALL
        </AppText>
      </View>

      <View style={styles.caller}>
        <View style={styles.avatarWrap}>
          <Animated.View style={[styles.ring, { backgroundColor: colors.emerald }, ringStyle]} />
          <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
            <Ionicons name="heart" size={44} color={white} />
          </View>
        </View>
        <AppText style={[styles.name, { color: white }]}>{APP_CONFIG.name}</AppText>
        <AppText variant="bodyStrong" style={{ color: faded }}>
          Medication Reminder
        </AppText>
        <AppText style={{ color: faded }} accessibilityLiveRegion="polite">
          {status}
        </AppText>
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.messageWrap}>
        <View style={styles.message}>
          {phase === 'ringing' ? (
            <AppText style={[styles.messageText, { color: white }]}>{script.ringing}</AppText>
          ) : null}
          {phase === 'connected' ? (
            <>
              <AppText style={[styles.messageText, { color: white }]}>{script.greeting}</AppText>
              {script.medicines.map((line) => (
                <View key={line} style={styles.medRow}>
                  <Ionicons name="medkit-outline" size={18} color={white} />
                  <AppText style={[styles.flex, { color: white }]}>{line}</AppText>
                </View>
              ))}
              <AppText style={{ color: faded }}>{script.closing}</AppText>
            </>
          ) : null}
          {phase === 'ended' ? (
            <AppText style={[styles.messageText, { color: white }]}>
              {endReason === 'hung_up'
                ? 'Thanks for answering.'
                : 'Your medicine reminder is still in Carevia.'}{' '}
              Mark your dose on Home when you have taken it, or skip it.
            </AppText>
          ) : null}
        </View>
      </ScrollView>

      {phase === 'ringing' ? (
        <View style={styles.controls}>
          <CallButton
            label="Decline"
            accessibilityLabel="Decline demo call"
            color={colors.danger}
            icon="call"
            rotate
            onPress={() => end('declined')}
          />
          <CallButton
            label="Accept"
            accessibilityLabel="Accept demo call"
            color={colors.success}
            icon="call"
            onPress={accept}
          />
        </View>
      ) : null}
      {phase === 'connected' ? (
        <View style={styles.controls}>
          <CallButton
            label="End call"
            accessibilityLabel="End demo call"
            color={colors.danger}
            icon="call"
            rotate
            onPress={() => end('hung_up')}
          />
        </View>
      ) : null}
      {phase === 'ended' ? (
        <View style={styles.endActions}>
          <GlassButton title="Go to Home" onPress={() => router.dismissTo('/')} />
          <GlassButton title="Close" variant="outline" onPress={() => router.back()} />
        </View>
      ) : null}

      <AppText variant="caption" style={[styles.footer, { color: faded }]}>
        {CALL_CHANNEL.label}: no phone call is made and nothing is marked as taken.
      </AppText>
    </View>
  );
}

function CallButton({
  label,
  accessibilityLabel,
  color,
  icon,
  rotate = false,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  color: string;
  icon: 'call';
  rotate?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.callButtonWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [styles.callButton, { backgroundColor: color, opacity: pressed ? 0.85 : 1 }]}>
        <Ionicons
          name={icon}
          size={32}
          color={colors.onPrimary}
          style={rotate ? styles.hangUpIcon : undefined}
        />
      </Pressable>
      <AppText variant="label" style={{ color: colors.onPrimary }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    gap: spacing.lg,
  },
  flex: {
    flex: 1,
  },
  demoTag: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  demoText: {
    letterSpacing: 1,
  },
  caller: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  avatarWrap: {
    width: 128,
    height: 128,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  ring: {
    position: 'absolute',
    width: 104,
    height: 104,
    borderRadius: 52,
  },
  avatar: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontFamily: fontFamily.extraBold,
    fontSize: 30,
    lineHeight: 38,
  },
  messageWrap: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  message: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  messageText: {
    fontSize: 18,
    lineHeight: 26,
  },
  medRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
  },
  callButtonWrap: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  callButton: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hangUpIcon: {
    transform: [{ rotate: '135deg' }],
  },
  endActions: {
    gap: spacing.sm,
  },
  footer: {
    textAlign: 'center',
  },
});
