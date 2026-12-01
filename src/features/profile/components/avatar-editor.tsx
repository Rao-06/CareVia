import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, GlassButton, ICON_SIZE, NoticeBanner } from '@/components/ui';
import { spacing, useAppTheme } from '@/theme';

import { pickProfilePhoto } from '../services';

export interface AvatarEditorProps {
  name: string;
  uri: string | null;
  onChange: (uri: string | null) => void;
}

/** Shows the current photo (or initials) with Choose / Change / Remove actions. Changes are saved with the form. */
export function AvatarEditor({ name, uri, onChange }: AvatarEditorProps) {
  const { colors } = useAppTheme();
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const choose = async () => {
    setError(null);
    setPicking(true);
    const result = await pickProfilePhoto();
    setPicking(false);
    if (result.status === 'picked') onChange(result.uri);
    if (result.status === 'error') setError(result.message);
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={uri ? 'Change profile photo' : 'Choose a profile photo'}
        disabled={picking}
        onPress={choose}
        style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <Avatar name={name || 'Patient'} uri={uri} size={104} />
        <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.surface }]}>
          <Ionicons name="camera" size={16} color={colors.onPrimary} />
        </View>
      </Pressable>
      <View style={styles.actions}>
        <GlassButton
          size="sm"
          title={uri ? 'Change photo' : 'Choose photo'}
          variant="secondary"
          loading={picking}
          icon={<Ionicons name="image-outline" size={ICON_SIZE.sm} color={colors.primary} />}
          onPress={choose}
        />
        {uri ? (
          <GlassButton size="sm" title="Remove" variant="dangerGhost" onPress={() => onChange(null)} />
        ) : null}
      </View>
      {error ? <NoticeBanner tone="danger" message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: spacing.md,
  },
  badge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
