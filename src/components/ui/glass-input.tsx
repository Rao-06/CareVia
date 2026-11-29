import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { MAX_FONT_SCALE, MIN_TOUCH_TARGET, radius, spacing, typography, useAppTheme } from '@/theme';

import { AppText } from './app-text';

export interface GlassInputProps extends TextInputProps {
  label: string;
  /** Helper text shown under the field when there is no error. */
  hint?: string;
  /** Validation message. When set, the field is styled and announced as invalid. */
  error?: string | null;
  /** Non-blocking caution, e.g. "Please check" on an uncertain OCR value. Errors take priority. */
  warning?: string;
  /** Optional decorative icon inside the field, before the text. */
  leftIcon?: ReactNode;
  /** Optional element after the text, e.g. a show/hide password toggle. */
  right?: ReactNode;
  /** Hide the visible label (e.g. a search field); it is still read by screen readers. */
  hideLabel?: boolean;
}

/** Labelled frosted text field with hint and error display. */
export function GlassInput({
  label,
  hint,
  error,
  warning,
  leftIcon,
  right,
  hideLabel = false,
  style,
  onFocus,
  onBlur,
  editable = true,
  ...rest
}: GlassInputProps) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? colors.danger : warning ? colors.warning : focused ? colors.borderFocus : colors.border;
  const message = error ?? warning ?? hint;
  const messageColor = error ? 'danger' : warning ? 'warning' : 'textSecondary';

  return (
    <View style={styles.container}>
      {hideLabel ? null : <AppText variant="label">{label}</AppText>}
      <View
        style={[
          styles.field,
          {
            backgroundColor: editable ? colors.glassSurfaceStrong : colors.disabled,
            borderColor,
            borderWidth: focused || error || warning ? 1.5 : 1,
            boxShadow: focused && !error && !warning ? '0px 0px 0px 3px rgba(7, 155, 112, 0.15)' : undefined,
          },
        ]}>
        {leftIcon ? (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {leftIcon}
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={message}
          accessibilityState={{ disabled: !editable }}
          editable={editable}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          placeholderTextColor={colors.textPlaceholder}
          selectionColor={colors.primary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, typography.body, { color: colors.text }, style]}
          {...rest}
        />
        {right}
      </View>
      {message ? (
        <AppText variant="caption" color={messageColor} accessibilityLiveRegion={error || warning ? 'polite' : 'none'}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  field: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    paddingVertical: spacing.sm,
  },
});
