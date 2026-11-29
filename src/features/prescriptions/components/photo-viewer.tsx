import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

import { GlassModal } from '@/components/ui';
import { privateImage } from '@/services/api';
import { radius } from '@/theme';

export interface PhotoViewerProps {
  uri: string;
  visible: boolean;
  onClose: () => void;
}

/** Shows the whole prescription photo, so the patient can compare it while reviewing. */
export function PhotoViewer({ uri, visible, onClose }: PhotoViewerProps) {
  return (
    <GlassModal visible={visible} title="Prescription photo" onClose={onClose}>
      <Image
        {...privateImage(uri)}
        style={styles.image}
        contentFit="contain"
        accessibilityLabel="Photo of your prescription"
      />
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  image: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radius.md,
  },
});
