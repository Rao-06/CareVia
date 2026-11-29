import { StyleSheet } from 'react-native';

import { spacing } from '@/theme';

import { GlassSurface, type GlassSurfaceProps } from './glass-surface';

export type GlassCardProps = GlassSurfaceProps;

/**
 * Frosted card for grouping content. The default container for screen content,
 * so important text (medicines, doses, reminders) always sits on a readable surface.
 *
 * In long scrolling lists (e.g. medicine lists) pass blur={false}: the card
 * keeps the glass look with a more opaque fill, and Android avoids running
 * many blur views at once.
 */
export function GlassCard({ style, ...rest }: GlassCardProps) {
  return <GlassSurface style={[styles.card, style]} {...rest} />;
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.lg,
    gap: spacing.md,
  },
});
