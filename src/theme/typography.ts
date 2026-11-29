import type { TextStyle } from 'react-native';

/**
 * Plus Jakarta Sans font faces. Loaded once in the root layout (src/app/_layout.tsx).
 * Each weight is its own family name, which is how custom fonts must be
 * referenced on Android — do not combine these with `fontWeight`.
 */
export const fontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extraBold: 'PlusJakartaSans_800ExtraBold',
} as const;

/**
 * Type scale (Plus Jakarta Sans). Comfortable for older readers without
 * feeling oversized: body 16, secondary text 14, nothing smaller except tab
 * labels. Every size grows with the phone's font-size setting (up to
 * MAX_FONT_SCALE).
 */
export const typography = {
  /** Large numbers and the welcome title. */
  display: {
    fontFamily: fontFamily.extraBold,
    fontSize: 30,
    lineHeight: 38,
    letterSpacing: -0.5,
  },
  /** Screen titles. */
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.3,
  },
  /** Section and card headings. */
  heading: { fontFamily: fontFamily.bold, fontSize: 18, lineHeight: 26 },
  body: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fontFamily.semiBold, fontSize: 16, lineHeight: 24 },
  /** Field labels, chip and button text in compact controls. */
  label: { fontFamily: fontFamily.semiBold, fontSize: 14, lineHeight: 20 },
  /** Supporting text under headings and values. */
  caption: { fontFamily: fontFamily.medium, fontSize: 14, lineHeight: 20 },
} as const satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

/**
 * Upper limit for system font scaling so very large accessibility sizes
 * still fit on screen. 2x is generous enough for low-vision users.
 */
export const MAX_FONT_SCALE = 2;
