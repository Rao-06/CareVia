import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

/** Small text tag, e.g. "Not verified" or "Provided by you". */
export function Tag({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'warning' }) {
  const { colors } = useAppTheme();
  const fg = tone === 'warning' ? colors.warning : colors.textSecondary;
  const bg = tone === 'warning' ? colors.warningSoft : colors.surfaceMuted;

  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <AppText variant="label" style={{ color: fg }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
});
