import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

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
      <Avatar name={name || 'Patient'} uri={uri} size={112} />
      <View style={styles.actions}>
        <GlassButton
          size="sm"
          title={uri ? 'Change photo' : 'Choose photo'}
          variant="secondary"
          loading={picking}
          icon={<Ionicons name="image-outline" size={ICON_SIZE.md} color={colors.primary} />}
          onPress={choose}
        />
        {uri ? (
          <GlassButton size="sm" title="Remove photo" variant="dangerGhost" onPress={() => onChange(null)} />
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
  actions: {
    alignSelf: 'stretch',
    gap: spacing.xs,
  },
});
