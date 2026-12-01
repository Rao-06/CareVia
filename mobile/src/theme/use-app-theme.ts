import { colors, type ThemeColors } from './colors';

export interface AppTheme {
  colors: ThemeColors;
}

const theme: AppTheme = { colors };

/**
 * Returns the active theme. Carevia uses a single light glass theme today;
 * components read colours through this hook so a future appearance (e.g. a
 * high-contrast mode) can be added in one place.
 */
export function useAppTheme(): AppTheme {
  return theme;
}
