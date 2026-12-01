import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { ICON_SIZE, type IconName } from './icon';

export interface SettingsRowProps {
  icon: IconName;
  label: string;
  /** Optional second line, e.g. "When and how Carevia reminds you". */
  description?: string;
  onPress: () => void;
  /** Destructive rows (e.g. Log out) are shown in red. */
  tone?: 'default' | 'danger';
  /** Optional element before the chevron, e.g. a status tag. */
  accessory?: ReactNode;
}

/**
 * One row of a settings list: icon tile, label (and description), chevron.
 * The whole row is the tap target. Separators come from SettingsList.
 */
export function SettingsRow({ icon, label, description, onPress, tone = 'default', accessory }: SettingsRowProps) {
  const { colors } = useAppTheme();
  const danger = tone === 'danger';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft }]}>
      <View style={[styles.icon, { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft }]}>
        <Ionicons name={icon} size={ICON_SIZE.md} color={danger ? colors.danger : colors.primary} />
      </View>
      <View style={styles.text}>
        <AppText variant="bodyStrong" color={danger ? 'danger' : 'text'}>
          {label}
        </AppText>
        {description ? (
          <AppText variant="caption" color="textSecondary">
            {description}
          </AppText>
        ) : null}
      </View>
      {accessory}
      {!danger ? <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} /> : null}
    </Pressable>
  );
}

/** Groups SettingsRows with hairline separators between them. */
export function SettingsList({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <View>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? [styles.separated, { borderTopColor: colors.border }] : undefined}>
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: 2,
  },
  separated: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
