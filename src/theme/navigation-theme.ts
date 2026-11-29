import { DefaultTheme, type Theme } from 'expo-router';

import { colors } from './colors';

/**
 * Maps Carevia colours onto the navigation theme. Screen backgrounds are
 * transparent because every screen draws the shared AppBackground itself.
 */
export function getNavigationTheme(): Theme {
  return {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.glassSurfaceStrong,
      text: colors.text,
      border: colors.glassBorder,
      notification: colors.danger,
    },
  };
}
