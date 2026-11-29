import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { radius, spacing, useAppTheme, type ThemeColors } from '@/theme';

import { AppText } from './app-text';
import { ICON_SIZE, type IconName } from './icon';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

export interface NoticeBannerProps {
  tone?: NoticeTone;
  title?: string;
  message: string;
}

const ICONS: Record<NoticeTone, IconName> = {
  info: 'information-circle',
  success: 'checkmark-circle',
  warning: 'alert-circle',
  danger: 'close-circle',
};

function toneColors(tone: NoticeTone, colors: ThemeColors) {
  switch (tone) {
    case 'info':
      return { fg: colors.info, bg: colors.infoSoft };
    case 'success':
      return { fg: colors.success, bg: colors.successSoft };
    case 'warning':
      return { fg: colors.warning, bg: colors.warningSoft };
    case 'danger':
      return { fg: colors.danger, bg: colors.dangerSoft };
  }
}

/** Inline message box: an icon, an optional title and a message. Announced to screen readers. */
export function NoticeBanner({ tone = 'info', title, message }: NoticeBannerProps) {
  const { colors } = useAppTheme();
  const c = toneColors(tone, colors);

  return (
    <View
      accessible
      accessibilityRole={tone === 'danger' ? 'alert' : 'summary'}
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: c.bg }]}>
      <Ionicons name={ICONS[tone]} size={ICON_SIZE.lg} color={c.fg} style={styles.icon} />
      <View style={styles.text}>
        {title ? (
          <AppText variant="bodyStrong" style={{ color: c.fg }}>
            {title}
          </AppText>
        ) : null}
        <AppText variant="caption" color="text">
          {message}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  icon: {
    marginTop: -1,
  },
  text: {
    flex: 1,
    gap: 2,
  },
});
