import { ActivityIndicator, StyleSheet } from 'react-native';

import { spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { GlassCard } from './glass-card';

/** Spinner with a short message, announced to screen readers. */
export function LoadingState({ message }: { message: string }) {
  const { colors } = useAppTheme();

  return (
    <GlassCard style={styles.card} accessible accessibilityRole="progressbar" accessibilityLabel={message}>
      <ActivityIndicator size="large" color={colors.emerald} />
      <AppText color="textSecondary" align="center">
        {message}
      </AppText>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
  },
});
