import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE } from '@/components/ui';
import { spacing, useAppTheme } from '@/theme';
import { PASSWORD_RULES } from '@/validation/rules';

/** Live checklist of password rules. Each rule shows an icon and words, not colour alone. */
export function PasswordRequirements({ password, compact = false }: { password: string; compact?: boolean }) {
  const { colors } = useAppTheme();

  return (
    <View style={compact ? styles.grid : styles.list} accessibilityLabel="Password requirements">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <View
            key={rule.id}
            style={[styles.row, compact && styles.half]}
            accessible
            accessibilityLabel={`${rule.label}: ${met ? 'done' : 'not yet'}`}>
            <Ionicons
              name={met ? 'checkmark-circle' : 'ellipse-outline'}
              size={ICON_SIZE.sm}
              color={met ? colors.success : colors.textPlaceholder}
            />
            <AppText variant="caption" color={met ? 'success' : 'textSecondary'}>
              {rule.label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.xs,
  },
  // Two rules per line, so the list takes half the height.
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.xs,
  },
  half: {
    width: '50%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
