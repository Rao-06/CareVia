import { useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useState } from 'react';

/**
 * Stops the screen from closing (back button, swipe, router.back) while
 * `hasUnsavedChanges` is true, and lets the screen ask the patient first.
 * Pair with <DiscardChangesModal visible={guard.isAsking} … />.
 */
export function useUnsavedChangesGuard(hasUnsavedChanges: boolean) {
  const navigation = useNavigation();
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  usePreventRemove(hasUnsavedChanges, ({ data }) => {
    setPendingLeave(() => () => navigation.dispatch(data.action));
  });

  const keepEditing = useCallback(() => setPendingLeave(null), []);

  const discardAndLeave = useCallback(() => {
    const leave = pendingLeave;
    setPendingLeave(null);
    leave?.();
  }, [pendingLeave]);

  return { isAsking: pendingLeave !== null, keepEditing, discardAndLeave };
}
