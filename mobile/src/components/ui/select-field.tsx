import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { BottomSheet } from './bottom-sheet';
import { ICON_SIZE, type IconName } from './icon';
import { PressableField } from './pressable-field';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** Optional second line under the label in the list. */
  description?: string;
}

export interface SelectFieldProps<T extends string> {
  label: string;
  options: readonly SelectOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
  icon?: IconName;
  hint?: string;
  error?: string | null;
}

/**
 * Dropdown: a field showing the chosen option; tapping it opens a list of
 * every option in a bottom sheet, with a tick on the chosen one.
 */
export function SelectField<T extends string>({
  label,
  options,
  value,
  onChange,
  placeholder = 'Choose…',
  icon,
  hint,
  error,
}: SelectFieldProps<T>) {
  const { colors } = useAppTheme();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.value === value) ?? null;

  return (
    <>
      <PressableField
        label={label}
        value={chosen?.label ?? null}
        placeholder={placeholder}
        icon={icon}
        hint={hint}
        error={error}
        onPress={() => setOpen(true)}
      />
      <BottomSheet visible={open} title={label.replace(/\s*\*$/, '')} onClose={() => setOpen(false)}>
        <ScrollView style={{ maxHeight: height * 0.6 }} contentContainerStyle={styles.list} accessibilityRole="radiogroup">
          {options.map((o) => {
            const selected = o.value === value;
            return (
              <Pressable
                key={o.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={o.description ? `${o.label}. ${o.description}` : o.label}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.option,
                  {
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected || pressed ? colors.primarySoft : colors.glassSurfaceStrong,
                  },
                ]}>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" color={selected ? 'primaryDeep' : 'text'}>
                    {o.label}
                  </AppText>
                  {o.description ? (
                    <AppText variant="caption" color="textSecondary">
                      {o.description}
                    </AppText>
                  ) : null}
                </View>
                <Ionicons
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={ICON_SIZE.md}
                  color={selected ? colors.primary : colors.textPlaceholder}
                />
              </Pressable>
            );
          })}
        </ScrollView>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm, paddingBottom: spacing.sm },
  option: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  flex: { flex: 1 },
});
