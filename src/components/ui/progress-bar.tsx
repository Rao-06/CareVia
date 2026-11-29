import { StyleSheet, View } from 'react-native';

import { radius, useAppTheme } from '@/theme';

export interface ProgressBarProps {
  /** 0 to 1. Values outside the range are clamped. */
  progress: number;
  /** Spoken by screen readers, e.g. "2 of 4 doses taken". */
  accessibilityLabel: string;
  height?: number;
}

/** Horizontal progress bar. Always pair it with a text summary on screen. */
export function ProgressBar({ progress, accessibilityLabel, height = 8 }: ProgressBarProps) {
  const { colors } = useAppTheme();
  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={[styles.track, { height, backgroundColor: colors.primarySoft }]}>
      <View style={[styles.fill, { width: `${clamped * 100}%`, backgroundColor: colors.emerald }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
});
