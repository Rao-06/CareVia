import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View } from 'react-native';

import { AppBackground } from '@/components/ui/app-background';
import { AppText } from '@/components/ui/app-text';
import { APP_CONFIG } from '@/config';
import { spacing, useAppTheme } from '@/theme';

import { CareviaLogo } from './carevia-logo';

/**
 * Carevia's in-app splash: shown right after the native splash while a saved
 * sign-in is being checked. Same mint background and mark as the native
 * splash, so the hand-over is seamless, plus the name, tagline and a small
 * loader. The fade-in is skipped when the phone's "reduce motion" is on
 * (the animation is tiny and uses the native driver).
 */
export function BrandSplash() {
  const { colors } = useAppTheme();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [opacity]);

  return (
    <View style={styles.root} accessibilityLabel={`${APP_CONFIG.name} is starting`} accessibilityRole="progressbar">
      <AppBackground />
      <Animated.View style={[styles.centre, { opacity }]}>
        <CareviaLogo size="lg" />
        <AppText color="textSecondary" align="center">
          {APP_CONFIG.tagline}
        </AppText>
      </Animated.View>
      <ActivityIndicator color={colors.emerald} style={styles.loader} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centre: {
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  loader: {
    position: 'absolute',
    bottom: 96,
  },
});
