import { BlurView } from 'expo-blur';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';

import { useReduceTransparency } from '@/hooks/use-reduce-transparency';
import { glass, radius as radii, shadows, useAppTheme } from '@/theme';

import { useBlurTarget } from './blur-target';

export interface GlassSurfaceProps extends ViewProps {
  /** Use a real background blur where the platform supports it. Default true. */
  blur?: boolean;
  /** Corner radius. Default `radius.lg`. */
  radius?: number;
  /** Shadow depth. Default 'surface'. */
  elevation?: 'none' | 'surface' | 'floating';
}

/**
 * Base frosted-glass layer that every Glass* component is built on.
 *
 * Readability rules:
 * - With blur: translucent white (glassSurface) over a real blur.
 * - Without blur (Android below 12, no blur target, or blur={false}): a more
 *   opaque white (glassSurfaceStrong) so text never sits on a busy background.
 * - With iOS "Reduce Transparency" turned on: solid white.
 */
export function GlassSurface({
  blur = true,
  radius = radii.lg,
  elevation = 'surface',
  style,
  children,
  ...rest
}: GlassSurfaceProps) {
  const { colors } = useAppTheme();
  const reduceTransparency = useReduceTransparency();
  const blurTarget = useBlurTarget();

  const platformCanBlur =
    Platform.OS === 'android' ? blurTarget !== null && Number(Platform.Version) >= glass.androidMinBlurApi : true;
  const useBlur = blur && !reduceTransparency && platformCanBlur;

  const fill = reduceTransparency ? colors.surface : useBlur ? colors.glassSurface : colors.glassSurfaceStrong;

  return (
    <View
      style={[
        styles.base,
        {
          borderRadius: radius,
          borderColor: colors.glassBorder,
          boxShadow: elevation === 'none' ? undefined : shadows[elevation],
        },
        style,
      ]}
      {...rest}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
        {useBlur ? (
          <BlurView
            tint="light"
            intensity={glass.blurIntensity}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurReductionFactor={glass.androidBlurReductionFactor}
            blurTarget={blurTarget ?? undefined}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
  },
});
