import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { privateImage } from '@/services/api';
import { fontFamily, useAppTheme } from '@/theme';

import { AppText } from './app-text';

export interface AvatarProps {
  name: string;
  /** Local or remote image URI. Falls back to initials when null. */
  uri?: string | null;
  size?: number;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Round profile picture, or the person's initials when there is no photo. */
export function Avatar({ name, uri, size = 56 }: AvatarProps) {
  const { colors } = useAppTheme();
  const shape = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={uri ? `Profile photo of ${name}` : `${name}, no profile photo`}
      style={[
        styles.base,
        shape,
        {
          backgroundColor: colors.primarySoft,
          borderColor: colors.glassBorder,
        },
      ]}>
      {uri ? (
        <Image {...privateImage(uri)} style={shape} contentFit="cover" transition={150} />
      ) : (
        <AppText
          style={{
            fontFamily: fontFamily.bold,
            fontSize: size * 0.36,
            lineHeight: size * 0.46,
            color: colors.primary,
          }}>
          {initialsOf(name)}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    overflow: 'hidden',
  },
});
