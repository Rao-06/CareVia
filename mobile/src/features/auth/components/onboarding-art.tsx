import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import type { IconName } from '@/components/ui';
import { radius, shadows, useAppTheme } from '@/theme';

export interface OnboardingArtProps {
  /** The main symbol of the slide. */
  icon: IconName;
  /** Two or three small supporting symbols floating around it. */
  chips: IconName[];
  /** Diameter of the artwork. */
  size: number;
}

const CHIP_POSITIONS = [
  { top: '6%', left: '2%' },
  { top: '14%', right: '0%' },
  { bottom: '6%', left: '10%' },
] as const;

/**
 * Onboarding illustration built from Carevia's own shapes and colours: a
 * frosted circle holding a forest-green tile with the slide's symbol, and a
 * few floating glass chips. Decorative only (hidden from screen readers) —
 * the slide's title and text carry the meaning.
 */
export function OnboardingArt({ icon, chips, size }: OnboardingArtProps) {
  const { colors } = useAppTheme();
  const tile = size * 0.46;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}>
      <View
        style={[
          styles.halo,
          { borderRadius: size / 2, backgroundColor: colors.glassSurface, borderColor: colors.glassBorder },
        ]}
      />
      <View style={[styles.inner, { borderRadius: size }]}>
        <View style={[styles.ring, { width: size * 0.72, height: size * 0.72, borderRadius: size, borderColor: colors.glassBorder }]} />
      </View>
      <View style={[styles.centre, StyleSheet.absoluteFill]}>
        <View style={{ width: tile, height: tile, borderRadius: tile * 0.3, boxShadow: shadows.floating, overflow: 'hidden' }}>
          <LinearGradient
            colors={[colors.emerald, colors.primary, colors.primaryDeep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, styles.centre]}>
            <Ionicons name={icon} size={tile * 0.46} color={colors.onPrimary} />
          </LinearGradient>
        </View>
      </View>
      {chips.slice(0, 3).map((chip, i) => (
        <View
          key={chip}
          style={[
            styles.chip,
            CHIP_POSITIONS[i],
            { backgroundColor: colors.surface, borderColor: colors.glassBorder, boxShadow: shadows.surface },
          ]}>
          <Ionicons name={chip} size={22} color={colors.emerald} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  halo: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1,
  },
  inner: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    borderWidth: 2,
  },
  centre: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
