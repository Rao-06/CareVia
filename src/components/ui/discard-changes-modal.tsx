import { AppText } from './app-text';
import { GlassButton } from './glass-button';
import { GlassModal } from './glass-modal';

export interface DiscardChangesModalProps {
  visible: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}

/** "Discard changes?" confirmation used by every edit form. */
export function DiscardChangesModal({ visible, onKeepEditing, onDiscard }: DiscardChangesModalProps) {
  return (
    <GlassModal
      visible={visible}
      title="Discard changes?"
      closeLabel="Keep editing"
      onClose={onKeepEditing}
      actions={<GlassButton title="Discard changes" variant="danger" onPress={onDiscard} />}>
      <AppText>You have changes that are not saved yet. If you leave now, they will be lost.</AppText>
    </GlassModal>
  );
}
