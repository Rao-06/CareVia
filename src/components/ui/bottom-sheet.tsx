import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MAX_CONTENT_WIDTH, radius, shadows, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { IconButton } from './icon-button';

export interface BottomSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  /** Called by the close button, a tap on the dimmed area, and the Android back button. */
  onClose: () => void;
  children: ReactNode;
}

const TRAVEL = 480;

/**
 * Panel that slides up from the bottom of the screen, for choosing between a
 * few actions (e.g. Take Photo / Choose from Gallery). Has a visible close
 * button; tapping the dimmed area also closes it. The slide is skipped when
 * the phone's "reduce motion" setting is on.
 */
export function BottomSheet({ visible, title, subtitle, onClose, children }: BottomSheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    progress.setValue(0);
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) progress.setValue(1);
        else
          Animated.spring(progress, {
            toValue: 1,
            damping: 22,
            stiffness: 220,
            mass: 0.9,
            useNativeDriver: true,
          }).start();
      });
    return () => {
      cancelled = true;
    };
  }, [visible, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [TRAVEL, 0],
  });

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.sm,
              boxShadow: shadows.floating,
              transform: [{ translateY }],
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <View style={styles.titles}>
              <AppText variant="heading" color="primaryDeep" style={styles.title}>
                {title}
              </AppText>
              {subtitle ? (
                <AppText variant="caption" color="textSecondary">
                  {subtitle}
                </AppText>
              ) : null}
            </View>
            <IconButton icon="close" accessibilityLabel="Close" onPress={onClose} variant="plain" />
          </View>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: radius.pill,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
  },
});
