import { Text, type TextProps } from 'react-native';

import { MAX_FONT_SCALE, typography, useAppTheme, type ThemeColors, type TypographyVariant } from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  /** Any key of the theme palette. Defaults to `text`. */
  color?: keyof ThemeColors;
  align?: 'left' | 'center' | 'right';
}

/** The only text component screens should use, so typography stays consistent. */
export function AppText({
  variant = 'body',
  color = 'text',
  align,
  style,
  maxFontSizeMultiplier = MAX_FONT_SCALE,
  ...rest
}: AppTextProps) {
  const { colors } = useAppTheme();
  const isHeading = variant === 'display' || variant === 'title' || variant === 'heading';

  return (
    <Text
      accessibilityRole={isHeading ? 'header' : undefined}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[typography[variant], { color: colors[color], textAlign: align }, style]}
      {...rest}
    />
  );
}
