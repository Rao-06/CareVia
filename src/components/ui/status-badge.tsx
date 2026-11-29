import { StyleSheet, View } from 'react-native';

import { getStatusStyle, radius, useAppTheme, type DoseStatus } from '@/theme';

import { AppText } from './app-text';

export interface StatusBadgeProps {
  status: DoseStatus;
}

/** Pill showing a dose state. Uses a coloured dot and a text label, never colour alone. */
export function StatusBadge({ status }: StatusBadgeProps) {
  const { colors } = useAppTheme();
  const s = getStatusStyle(status, colors);

  return (
    <View
      accessible
      accessibilityLabel={`Status: ${s.label}`}
      style={[styles.badge, { backgroundColor: s.background }]}>
      <View style={[styles.dot, { backgroundColor: s.accent }]} />
      <AppText variant="label" style={{ color: s.foreground }}>
        {s.label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
});
