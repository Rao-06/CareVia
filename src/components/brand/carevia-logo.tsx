import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { APP_CONFIG } from '@/config';
import { fontFamily, radius, shadows, spacing, useAppTheme } from '@/theme';

export interface CareviaLogoProps {
  size?: 'md' | 'lg';
}

/**
 * Temporary text-based Carevia logo: a deep-green mark with a heart and the
 * wordmark. Replace the mark with a designed logo asset when one exists.
 */
export function CareviaLogo({ size = 'md' }: CareviaLogoProps) {
  const { colors } = useAppTheme();
  const mark = size === 'lg' ? 64 : 44;
  const fontSize = size === 'lg' ? 36 : 26;

  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel={APP_CONFIG.name}>
      <View
        style={[
          styles.mark,
          {
            width: mark,
            height: mark,
            borderRadius: mark * 0.32,
            backgroundColor: colors.primary,
            boxShadow: shadows.button,
          },
        ]}>
        <Ionicons name="heart" size={mark * 0.5} color={colors.onPrimary} />
        <View style={[styles.pulse, { backgroundColor: colors.emerald, borderColor: colors.primary }]} />
      </View>
      <AppText
        style={{
          fontFamily: fontFamily.extraBold,
          fontSize,
          lineHeight: fontSize * 1.2,
          color: colors.primaryDeep,
        }}>
        {APP_CONFIG.name}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulse: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 16,
    height: 16,
    borderRadius: radius.pill,
    borderWidth: 3,
  },
});
