import { BlurTargetView } from 'expo-blur';
import { useRef, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { MAX_CONTENT_WIDTH, spacing, useAppTheme } from '@/theme';

import { AppBackground } from './app-background';
import { BlurTargetContext } from './blur-target';

export interface ScreenProps {
  children: ReactNode;
  /** Wrap content in a ScrollView (default). Turn off for screens that manage their own lists. */
  scroll?: boolean;
  /** Safe-area edges to pad. */
  edges?: Edge[];
  /** Fixed header above the content, usually a <GlassHeader />. */
  header?: ReactNode;
  contentStyle?: ViewStyle;
}

/**
 * Base layout for every Carevia screen:
 * - the shared AppBackground (also the Android blur target for glass surfaces),
 * - safe-area padding and keyboard avoidance,
 * - a centred max-width column for tablets and the web.
 */
export function Screen({ children, scroll = true, edges = ['top', 'bottom'], header, contentStyle }: ScreenProps) {
  const { colors } = useAppTheme();
  const blurTargetRef = useRef<ComponentRef<typeof View>>(null);
  const content = <View style={[styles.content, contentStyle]}>{children}</View>;

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <BlurTargetView ref={blurTargetRef} style={StyleSheet.absoluteFill}>
        <AppBackground />
      </BlurTargetView>
      <BlurTargetContext.Provider value={blurTargetRef}>
        <SafeAreaView edges={edges} style={styles.flex}>
          {header}
          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {scroll ? (
              <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {content}
              </ScrollView>
            ) : (
              content
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </BlurTargetContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
});
