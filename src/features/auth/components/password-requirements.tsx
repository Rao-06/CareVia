import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE } from '@/components/ui';
import { spacing, useAppTheme } from '@/theme';
import { PASSWORD_RULES } from '@/validation/rules';

/** Live checklist of password rules. Each rule shows an icon and words, not colour alone. */
export function PasswordRequirements({ password }: { password: string }) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.list} accessibilityLabel="Password requirements">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <View
            key={rule.id}
            style={styles.row}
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
