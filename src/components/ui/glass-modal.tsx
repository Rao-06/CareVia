import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { MAX_CONTENT_WIDTH, radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { GlassButton } from './glass-button';
import { GlassSurface } from './glass-surface';

export interface GlassModalProps {
  visible: boolean;
  title: string;
  /** Called by the close button and the Android back button. */
  onClose: () => void;
  children?: ReactNode;
  /** Action buttons shown above the close button (the main action first). */
  actions?: ReactNode;
  closeLabel?: string;
}

/**
 * Centred dialog over a dimmed backdrop, for confirmations and short details.
 *
 * Tapping the backdrop deliberately does not close it, so a confirmation
 * cannot be dismissed by accident. It closes through the button or the
 * Android back button. (On Android the dialog opens in its own window, so its
 * panel uses the opaque glass fill instead of a live blur.)
 */
export function GlassModal({ visible, title, onClose, children, actions, closeLabel = 'Close' }: GlassModalProps) {
  const { colors } = useAppTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <GlassSurface elevation="floating" radius={radius.xl} style={styles.panel} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.body} bounces={false}>
            <AppText variant="heading" color="primaryDeep" style={styles.title}>
              {title}
            </AppText>
            {children}
          </ScrollView>
          <View style={styles.actions}>
            {actions}
            <GlassButton title={closeLabel} variant="outline" onPress={onClose} />
          </View>
        </GlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  panel: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH - 80,
    maxHeight: '85%',
    padding: spacing.xl,
    gap: spacing.xl,
  },
  body: {
    gap: spacing.md,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
  },
  actions: {
    gap: spacing.sm,
  },
});
