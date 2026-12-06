import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { CONTROL_HEIGHT, MIN_TOUCH_TARGET, radius, shadows, spacing, useAppTheme, type ThemeColors } from '@/theme';

import { AppText } from './app-text';

/**
 * - primary: solid forest green — the one main action on a screen or card.
 * - secondary: soft green tint with green text — a second choice; visible on cards and on the background.
 * - outline: transparent with a green border — alternative actions next to a primary.
 * - ghost: text only — low-emphasis actions such as Cancel or Undo.
 * - danger: confirms a destructive action inside a confirmation dialog.
 * - dangerGhost: red text — opens a destructive action (e.g. Delete), which is then confirmed.
 */
export type GlassButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'dangerGhost';
export type GlassButtonSize = 'md' | 'sm';

export interface GlassButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  title: string;
  variant?: GlassButtonVariant;
  /** md: 48dp (default). sm: 40dp for compact actions inside cards and rows; its tap area still reaches 48dp. */
  size?: GlassButtonSize;
  /** Optional decorative icon before the title (use ICON_SIZE.sm). The title is what gets announced. */
  icon?: ReactNode;
  /** Shows a spinner and blocks presses while an action is running. */
  loading?: boolean;
  /**
   * Stretch to the width of the container. Defaults to true for md buttons
   * (form actions) and false for sm buttons, which size to their label.
   * Ghost buttons centre themselves when not full width.
   */
  fullWidth?: boolean;
  /** Share a row with other buttons equally (used inside button rows). */
  flex?: boolean;
  /** Where a button that does not stretch sits. Default: start (ghost buttons: center). */
  align?: 'start' | 'center' | 'end';
}

function variantColors(variant: GlassButtonVariant, colors: ThemeColors) {
  switch (variant) {
    case 'primary':
      return {
        bg: colors.primary,
        bgPressed: colors.primaryPressed,
        fg: colors.onPrimary,
        border: colors.primary,
      };
    case 'secondary':
      return {
        bg: 'rgba(7, 155, 112, 0.12)',
        bgPressed: 'rgba(7, 155, 112, 0.22)',
        fg: colors.primary,
        border: 'transparent',
      };
    case 'outline':
      return {
        bg: 'transparent',
        bgPressed: colors.primarySoft,
        fg: colors.primary,
        border: 'rgba(7, 89, 67, 0.35)',
      };
    case 'ghost':
      return {
        bg: 'transparent',
        bgPressed: colors.primarySoft,
        fg: colors.primary,
        border: 'transparent',
      };
    case 'danger':
      return {
        bg: colors.danger,
        bgPressed: '#962F2F',
        fg: colors.onPrimary,
        border: colors.danger,
      };
    case 'dangerGhost':
      return {
        bg: 'transparent',
        bgPressed: colors.dangerSoft,
        fg: colors.danger,
        border: 'transparent',
      };
  }
}

/** Carevia button. Compact, clearly labelled, with gentle press feedback. */
export function GlassButton({
  title,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth,
  flex = false,
  align,
  accessibilityLabel,
  hitSlop,
  ...rest
}: GlassButtonProps) {
  const { colors } = useAppTheme();
  const isDisabled = disabled || loading;
  const v = variantColors(variant, colors);
  const fg = isDisabled ? colors.onDisabled : v.fg;
  const stretch = flex ? false : (fullWidth ?? size === 'md');
  const height = CONTROL_HEIGHT[size];
  const extraHit = Math.max(0, (MIN_TOUCH_TARGET - height) / 2);
  const filled = variant === 'primary' || variant === 'danger';
  const textOnly = variant === 'ghost' || variant === 'dangerGhost';
  // Primary buttons get a gentle forest-green gradient (Primary → Deep Green).
  const gradient = variant === 'primary' && !isDisabled;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      hitSlop={hitSlop ?? (extraHit ? { top: extraHit, bottom: extraHit } : undefined)}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: height,
          paddingHorizontal: flex ? spacing.md : size === 'md' ? spacing.xl : spacing.lg,
          backgroundColor: isDisabled && !textOnly ? colors.disabled : pressed ? v.bgPressed : v.bg,
          borderColor: isDisabled && !textOnly ? 'transparent' : v.border,
          boxShadow: filled && !isDisabled && !pressed ? shadows.button : undefined,
          transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
        },
        // Buttons sharing a row fill its height, so neighbours are always the same size
        // even when one label wraps onto two lines.
        stretch || flex
          ? styles.stretch
          : styles[align ?? (variant === 'ghost' || variant === 'dangerGhost' ? 'center' : 'start')],
        flex && styles.flex,
      ]}
      {...rest}>
      {({ pressed }) => (
        <>
          {gradient ? (
            <LinearGradient
              colors={pressed ? [colors.primaryDeep, colors.primaryDeep] : [colors.primary, colors.primaryDeep]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[StyleSheet.absoluteFill, styles.gradient]}
            />
          ) : null}
          <View style={styles.content}>
            {loading ? <ActivityIndicator size="small" color={fg} /> : icon}
            <AppText
              variant={size === 'md' ? 'bodyStrong' : 'label'}
              style={{ color: fg }}
              numberOfLines={2}
              align="center">
              {title}
            </AppText>
          </View>
        </>
      )}
    </Pressable>
  );
}

/** Lays out two or three buttons side by side with equal widths (wraps to a column on narrow screens via flexWrap). */
export function ButtonRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stretch: {
    alignSelf: 'stretch',
  },
  start: {
    alignSelf: 'flex-start',
  },
  center: {
    alignSelf: 'center',
  },
  end: {
    alignSelf: 'flex-end',
  },
  flex: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
  },
  gradient: {
    borderRadius: radius.md - 1,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
