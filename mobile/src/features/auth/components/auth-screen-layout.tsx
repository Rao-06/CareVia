import { router, useCanGoBack } from 'expo-router';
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
  /** Tighter spacing (logo beside the back button) so a longer form fits on one screen. */
  compact?: boolean;
}

/**
 * Shared frame for Login, Registration and Forgot Password: back button,
 * centred logo, then one glass card with the title and the form. The shared
 * pharmaceutical background shows around it, as on every screen.
 */
export function AuthScreenLayout({ title, subtitle, children, footer, compact = false }: AuthScreenLayoutProps) {
  const canGoBack = useCanGoBack();
  return (
    <Screen contentStyle={compact ? styles.contentCompact : styles.content}>
      {compact ? (
        <View style={styles.compactTop}>
          <View style={styles.compactBack}>
            {canGoBack ? (
              <IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />
            ) : null}
          </View>
          <CareviaLogo />
          <View style={styles.compactBack} />
        </View>
      ) : (
        <>
          <View style={styles.topRow}>
            {canGoBack ? (
              <IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />
            ) : null}
          </View>
          <View style={styles.logo}>
            <CareviaLogo />
          </View>
        </>
      )}
      <GlassCard style={compact ? styles.cardCompact : styles.card}>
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
  // Centred top to bottom, so the free space is shared above and below the form.
  // When the form grows (password rules, keyboard) it still scrolls.
  contentCompact: {
    gap: spacing.md,
    justifyContent: 'center',
  },
  compactTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  compactBack: {
    width: 44,
  },
  cardCompact: {
    padding: spacing.lg,
    gap: spacing.md,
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
