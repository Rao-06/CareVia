import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CareviaLogo } from '@/components/brand/carevia-logo';
import { AppText, GlassButton, GlassCard, ICON_SIZE, Screen, type IconName } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

const HIGHLIGHTS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'medkit-outline',
    title: 'Your medicines in one place',
    text: 'Keep your medicines and prescriptions organised.',
  },
  {
    icon: 'alarm-outline',
    title: 'Gentle reminders',
    text: 'Get reminded when it is time for a dose.',
  },
  {
    icon: 'people-outline',
    title: 'Family support',
    text: 'Let someone you trust help, only if you allow it.',
  },
];

/** First screen for signed-out users. */
export function WelcomeScreen() {
  const { colors } = useAppTheme();

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.hero}>
        <CareviaLogo size="lg" />
        <AppText variant="display" color="primaryDeep" align="center">
          Care that stays with you
        </AppText>
        <AppText color="textSecondary" align="center">
          Carevia is your personal care companion. It helps you manage your medicines, follow your schedule and stay on
          track every day.
        </AppText>
      </View>

      <GlassCard>
        {HIGHLIGHTS.map((item) => (
          <View key={item.title} style={styles.highlight}>
            <View style={[styles.iconChip, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name={item.icon} size={ICON_SIZE.md} color={colors.primary} />
            </View>
            <View style={styles.highlightText}>
              <AppText variant="bodyStrong">{item.title}</AppText>
              <AppText variant="caption" color="textSecondary">
                {item.text}
              </AppText>
            </View>
          </View>
        ))}
      </GlassCard>

      <View style={styles.actions}>
        <GlassButton
          title="Get Started"
          icon={<Ionicons name="arrow-forward" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={() => router.push('/register')}
        />
        <GlassButton title="I already have an account" variant="outline" onPress={() => router.push('/login')} />
      </View>

      <AppText variant="caption" color="textSecondary" align="center">
        Carevia helps you organise your medicines. It does not replace advice from your doctor or pharmacist.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    justifyContent: 'center',
    gap: spacing.xl,
  },
  hero: {
    gap: spacing.md,
    alignItems: 'center',
  },
  highlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  iconChip: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightText: {
    flex: 1,
  },
  actions: {
    gap: spacing.sm,
  },
});
