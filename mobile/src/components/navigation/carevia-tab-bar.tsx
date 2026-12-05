import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassSurface, type IconName } from '@/components/ui';
import { MAX_CONTENT_WIDTH, radius, shadows, spacing, useAppTheme } from '@/theme';

const TAB_ICONS: Record<string, { outline: IconName; filled: IconName }> = {
  index: { outline: 'home-outline', filled: 'home' },
  medicines: { outline: 'medkit-outline', filled: 'medkit' },
  history: { outline: 'time-outline', filled: 'time' },
  profile: { outline: 'person-outline', filled: 'person' },
};

export interface CareviaTabBarProps extends BottomTabBarProps {
  /** Opens the prescription scanner (centre action). */
  onScan: () => void;
  /** Caregiver accounts: only Home and Profile (no medicines, scanner or history of their own). */
  caregiverOnly?: boolean;
}

/**
 * Floating glass tab bar: Home · Medicines · [Scan] · History · Profile.
 * Scan is an action, not a destination: the raised centre button opens the
 * scanner sheet. Tab presses follow the navigator's own rules (tabPress event,
 * then navigate). Hidden while the Android keyboard is open so it never covers
 * a text field.
 */
export function CareviaTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  onScan,
  caregiverOnly = false,
}: CareviaTabBarProps) {
  const { colors } = useAppTheme();
  const keyboardOpen = useAndroidKeyboardOpen();
  if (keyboardOpen) return null;

  const renderTab = (index: number) => {
    const route = state.routes[index];
    if (!route) return null;
    const focused = state.index === index;
    const { options } = descriptors[route.key] ?? { options: {} };
    const label = typeof options.title === 'string' ? options.title : route.name;
    const icons = TAB_ICONS[route.name] ?? {
      outline: 'ellipse-outline',
      filled: 'ellipse',
    };
    const color = focused ? colors.primary : colors.textSecondary;

    const onPress = () => {
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };

    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={label}
        onPress={onPress}
        onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
        style={styles.tab}>
        <View style={[styles.iconPill, focused && { backgroundColor: colors.primarySoft }]}>
          <Ionicons name={focused ? icons.filled : icons.outline} size={22} color={color} />
        </View>
        <AppText variant="label" numberOfLines={1} maxFontSizeMultiplier={1.4} style={[styles.label, { color }]}>
          {label}
        </AppText>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.outer,
        {
          paddingBottom: Math.max(insets.bottom, spacing.sm) + spacing.xs,
          backgroundColor: colors.backgroundAqua,
        },
      ]}>
      <GlassSurface blur={false} radius={radius.xl} elevation="floating" style={styles.bar}>
        <View accessibilityRole="tablist" style={styles.row}>
          {caregiverOnly ? (
            <>
              {renderTab(0)}
              {renderTab(3)}
            </>
          ) : (
            <>
              {renderTab(0)}
              {renderTab(1)}
              <View style={styles.tab}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Scan a prescription"
                  accessibilityHint="Take a photo or choose one from your gallery"
                  onPress={onScan}
                  style={({ pressed }) => [
                    styles.scan,
                    {
                      backgroundColor: pressed ? colors.primaryPressed : colors.primary,
                      borderColor: colors.surface,
                      boxShadow: shadows.button,
                      transform: [{ scale: pressed ? 0.95 : 1 }],
                    },
                  ]}>
                  <Ionicons name="scan" size={26} color={colors.onPrimary} />
                </Pressable>
                <AppText variant="label" maxFontSizeMultiplier={1.4} style={[styles.label, { color: colors.primary }]}>
                  Scan
                </AppText>
              </View>
              {renderTab(2)}
              {renderTab(3)}
            </>
          )}
        </View>
      </GlassSurface>
    </View>
  );
}

function useAndroidKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

const styles = StyleSheet.create({
  outer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  bar: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
  },
  tab: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
  },
  iconPill: {
    width: 52,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
  },
  scan: {
    width: 58,
    height: 58,
    borderRadius: radius.pill,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -30,
  },
});
