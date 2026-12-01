import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { MIN_TOUCH_TARGET, useAppTheme } from '@/theme';

import { GlassInput, type GlassInputProps } from './glass-input';
import { ICON_SIZE } from './icon';

export type PasswordInputProps = Omit<GlassInputProps, 'secureTextEntry' | 'right' | 'leftIcon'>;

/** GlassInput for passwords, with a lock icon and a Show/Hide toggle. */
export function PasswordInput(props: PasswordInputProps) {
  const { colors } = useAppTheme();
  const [visible, setVisible] = useState(false);

  return (
    <GlassInput
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      secureTextEntry={!visible}
      leftIcon={<Ionicons name="lock-closed-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((v) => !v)}
          style={styles.toggle}>
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={ICON_SIZE.md} color={colors.primary} />
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  toggle: {
    width: MIN_TOUCH_TARGET - 8,
    height: MIN_TOUCH_TARGET - 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
  },
});
