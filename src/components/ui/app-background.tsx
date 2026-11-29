import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme';

/**
 * Carevia's pharmaceutical backdrop: assets/images/app-background.jpg
 * (1170×2532, ~150 KB, bundled locally — never downloaded). A mint-to-aqua
 * gradient with softly blurred tablets and capsules kept near the edges, so
 * the centre where content sits stays calm. The blur is baked into the image,
 * so it costs nothing at runtime.
 */
const BACKGROUND = require('@/assets/images/app-background.jpg');

/**
 * The one shared background for every screen (sign-in, dashboard, medicines,
 * prescriptions, history, profile, caregivers):
 * 1. brand gradient underneath (no white flash while the image decodes),
 * 2. the capsule artwork,
 * 3. a soft light from the top for depth, and a faint emerald wash at the
 *    bottom so the floating tab bar sits on a grounded tone.
 * Never receives touches and is hidden from screen readers.
 *
 * Screens get it automatically through `Screen`; do not render it directly.
 */
export const AppBackground = memo(function AppBackground() {
  const { colors } = useAppTheme();

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <LinearGradient
        colors={[colors.background, colors.backgroundAqua]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Image source={BACKGROUND} contentFit="cover" style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.55)', 'rgba(255, 255, 255, 0)']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.5, y: 0.4 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(7, 155, 112, 0)', 'rgba(7, 155, 112, 0.06)']}
        start={{ x: 0.5, y: 0.6 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});
