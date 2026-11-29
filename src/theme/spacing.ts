/**
 * Spacing on an 8-point grid (4 is the half-step for tight icon/text gaps).
 * Use these tokens instead of raw numbers so every screen breathes the same way.
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/** Corner radii: calm, modern rounding — pills are reserved for chips, badges and the tab bar. */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

/**
 * Minimum touch target (48dp, the Android/Material guideline; iOS asks for 44pt).
 * Visual elements may be smaller as long as their tappable area reaches this.
 */
export const MIN_TOUCH_TARGET = 48;

/** Standard control heights. */
export const CONTROL_HEIGHT = {
  /** Default buttons and inputs. */
  md: 48,
  /** Compact buttons inside cards and rows (the hit area is extended to 48). */
  sm: 40,
} as const;

/** Content stops growing beyond this width on tablets and the web. */
export const MAX_CONTENT_WIDTH = 560;

/** Height of the floating tab bar, used to keep scrolling content clear of it. */
export const TAB_BAR_HEIGHT = 72;
