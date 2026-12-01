import Ionicons from '@expo/vector-icons/Ionicons';
import * as SecureStore from 'expo-secure-store';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CareviaLogo } from '@/components/brand/carevia-logo';
import { AppBackground, AppText, ICON_SIZE, type IconName } from '@/components/ui';
import { MAX_CONTENT_WIDTH, radius, spacing, useAppTheme } from '@/theme';

import { OnboardingArt } from '../components/onboarding-art';

interface Slide {
  key: string;
  icon: IconName;
  chips: IconName[];
  title: string;
  text: string;
}

/** Carevia's real features only — nothing here is promised that the app does not do. */
const SLIDES: Slide[] = [
  {
    key: 'medicines',
    icon: 'medkit',
    chips: ['scan-outline', 'document-text-outline', 'checkmark-circle-outline'],
    title: 'Your medicines, organised',
    text: 'Keep every medicine and prescription in one place. Scan a prescription and check what Carevia reads before anything is saved.',
  },
  {
    key: 'schedule',
    icon: 'alarm',
    chips: ['time-outline', 'notifications-outline', 'calendar-outline'],
    title: 'Stay on schedule',
    text: 'Gentle reminders at the times you choose, and a clear record of every dose you mark as taken.',
  },
  {
    key: 'caregivers',
    icon: 'people',
    chips: ['shield-checkmark-outline', 'heart-outline', 'person-add-outline'],
    title: 'Care you control',
    text: 'Invite someone you trust to help with your medicines. They only see what you allow, and you can remove access at any time.',
  },
];

const SEEN_KEY = 'carevia.onboarding-seen';
const markSeen = () => SecureStore.setItemAsync(SEEN_KEY, '1').catch(() => undefined);

const PANEL_COLORS = ['#075943', '#064B3B'] as const;

/**
 * First screen for signed-out patients: three short onboarding slides
 * (Skip / Next), ending with "Get started" and "I already have an account".
 * Seen once: returning patients open straight on the last slide.
 */
export function WelcomeScreen() {
  const { width, height } = useWindowDimensions();
  const [ready, setReady] = useState(false);
  const [startIndex, setStartIndex] = useState(0);
  const [index, setIndex] = useState(0);
  const [list, setList] = useState<FlatList<Slide> | null>(null);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(SEEN_KEY)
      .catch(() => null)
      .then((seen) => {
        if (!active) return;
        const start = seen ? SLIDES.length - 1 : 0;
        setStartIndex(start);
        setIndex(start);
        setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const pageWidth = Math.min(width, MAX_CONTENT_WIDTH);
  const artSize = Math.min(pageWidth * 0.66, height * 0.3, 280);
  const last = index === SLIDES.length - 1;

  const goTo = (i: number) => {
    list?.scrollToIndex({ index: i, animated: true });
    setIndex(i);
  };
  const next = () => (last ? undefined : goTo(index + 1));
  const finish = (target: '/register' | '/login') => {
    markSeen();
    router.push(target);
  };

  // Swiping: the page that settles in view becomes the current slide.
  const onSwipeEnd = (x: number) => setIndex(Math.max(0, Math.min(SLIDES.length - 1, Math.round(x / pageWidth))));

  const slide = SLIDES[index] ?? SLIDES[0];

  return (
    <View style={styles.root}>
      <AppBackground />
      <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
        <View style={[styles.column, { maxWidth: MAX_CONTENT_WIDTH }]}>
          <View style={styles.topBar}>
            <CareviaLogo />
            {!last ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Skip the introduction"
                hitSlop={12}
                onPress={() => goTo(SLIDES.length - 1)}
                style={({ pressed }) => [styles.skip, pressed && { opacity: 0.6 }]}>
                <AppText variant="label" color="primary">
                  Skip
                </AppText>
              </Pressable>
            ) : null}
          </View>

          {ready ? (
            <FlatList
              ref={setList}
              data={SLIDES}
              keyExtractor={(s) => s.key}
              horizontal
              pagingEnabled
              bounces={false}
              showsHorizontalScrollIndicator={false}
              initialScrollIndex={startIndex}
              getItemLayout={(_, i) => ({ length: pageWidth, offset: pageWidth * i, index: i })}
              onMomentumScrollEnd={(e) => onSwipeEnd(e.nativeEvent.contentOffset.x)}
              style={styles.flex}
              renderItem={({ item }) => (
                <View style={[styles.artPage, { width: pageWidth }]}>
                  <OnboardingArt icon={item.icon} chips={item.chips} size={artSize} />
                </View>
              )}
            />
          ) : (
            <View style={styles.flex} />
          )}

          <View style={styles.panelWrap}>
            <LinearGradient colors={PANEL_COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.panel}>
              <View accessible accessibilityRole="summary" style={styles.panelText}>
                <AppText variant="title" align="center" style={styles.onDark}>
                  {slide.title}
                </AppText>
                <AppText align="center" style={styles.onDarkMuted}>
                  {slide.text}
                </AppText>
              </View>

              <View style={styles.dots} accessibilityLabel={`Step ${index + 1} of ${SLIDES.length}`} accessible>
                {SLIDES.map((s, i) => (
                  <View
                    key={s.key}
                    style={[
                      styles.dot,
                      i === index ? styles.dotActive : null,
                      { backgroundColor: i === index ? '#FFFFFF' : 'rgba(255,255,255,0.4)' },
                    ]}
                  />
                ))}
              </View>

              {last ? (
                <View style={styles.actions}>
                  <PanelButton label="Get started" icon="arrow-forward" filled onPress={() => finish('/register')} />
                  <PanelButton label="I already have an account" onPress={() => finish('/login')} />
                </View>
              ) : (
                <View style={styles.actions}>
                  <PanelButton label="Next" icon="arrow-forward" filled onPress={next} />
                </View>
              )}
            </LinearGradient>
          </View>

          <AppText variant="caption" color="textSecondary" align="center" style={styles.disclaimer}>
            Carevia helps you organise your medicines. It does not replace advice from your doctor or pharmacist.
          </AppText>
        </View>
      </SafeAreaView>
    </View>
  );
}

function PanelButton({
  label,
  icon,
  filled = false,
  onPress,
}: {
  label: string;
  icon?: IconName;
  filled?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const fg = filled ? colors.primary : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.panelButton,
        filled
          ? { backgroundColor: pressed ? '#E3F5EC' : '#FFFFFF' }
          : {
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.55)',
              backgroundColor: pressed ? 'rgba(255,255,255,0.12)' : 'transparent',
            },
        { transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}>
      <AppText variant="bodyStrong" style={{ color: fg }}>
        {label}
      </AppText>
      {icon ? <Ionicons name={icon} size={ICON_SIZE.md} color={fg} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  column: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    minHeight: 56,
  },
  skip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  artPage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelWrap: {
    paddingHorizontal: spacing.lg,
  },
  panel: {
    borderRadius: radius.xl + 8,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  panelText: {
    gap: spacing.sm,
  },
  onDark: {
    color: '#FFFFFF',
  },
  onDarkMuted: {
    color: 'rgba(255,255,255,0.88)',
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  dotActive: {
    width: 24,
  },
  actions: {
    gap: spacing.sm,
  },
  panelButton: {
    minHeight: 48,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  disclaimer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
});
