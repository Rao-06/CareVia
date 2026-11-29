import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CareviaLogo } from '@/components/brand/carevia-logo';
import { AppText, GlassCard, IconButton, Screen, type IconName } from '@/components/ui';
import { spacing } from '@/theme';

export interface AuthScreenLayoutProps {
  /** Kept for screen-specific meaning; the redesigned layout shows the logo instead of an icon tile. */
  icon?: IconName;
  title: string;
  subtitle: string;
  children: ReactNode;
  /** Content under the card, e.g. "Already have an account? Sign in". */
  footer?: ReactNode;
}

/**
 * Shared frame for Login, Registration and Forgot Password: back button,
 * centred logo, then one glass card with the title and the form. The shared
 * pharmaceutical background shows around it, as on every screen.
 */
export function AuthScreenLayout({ title, subtitle, children, footer }: AuthScreenLayoutProps) {
  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.topRow}>
        {router.canGoBack() ? (
          <IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />
        ) : null}
      </View>
      <View style={styles.logo}>
        <CareviaLogo />
      </View>
      <GlassCard style={styles.card}>
        <View style={styles.titles}>
          <AppText variant="title" color="primaryDeep">
            {title}
          </AppText>
          <AppText color="textSecondary">{subtitle}</AppText>
        </View>
        {children}
      </GlassCard>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.xl,
  },
  topRow: {
    minHeight: 44,
    flexDirection: 'row',
  },
  logo: {
    alignItems: 'center',
    marginTop: -spacing.lg,
  },
  card: {
    padding: spacing.xl,
    gap: spacing.lg,
  },
  titles: {
    gap: spacing.xs,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
});
