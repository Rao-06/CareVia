import { useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

type LeaveAction = Parameters<NonNullable<Parameters<typeof usePreventRemove>[1]>>[0]['data']['action'];

/**
 * Stops the screen from closing (back button, swipe, router.back) while
 * `hasUnsavedChanges` is true, and lets the screen ask the patient first.
 * Pair with <DiscardChangesModal visible={guard.isAsking} … />.
 *
 * "Discard" first switches the guard off and closes the dialog, and only then
 * repeats the navigation the patient asked for. Leaving straight from the
 * button press did nothing: the guard was still on (so the leave was stopped
 * again) and Android ignores navigation while a dialog is closing.
 */
export function useUnsavedChangesGuard(hasUnsavedChanges: boolean) {
  const navigation = useNavigation();
  const [asking, setAsking] = useState<LeaveAction | null>(null);
  const [leaving, setLeaving] = useState<LeaveAction | null>(null);

  usePreventRemove(hasUnsavedChanges && leaving === null, ({ data }) => setAsking(data.action));

  useEffect(() => {
    if (!leaving) return;
    // Wait one frame so the dialog has closed and the guard is off.
    const frame = requestAnimationFrame(() => navigation.dispatch(leaving));
    return () => cancelAnimationFrame(frame);
  }, [leaving, navigation]);

  const keepEditing = useCallback(() => setAsking(null), []);

  const discardAndLeave = useCallback(() => {
    setLeaving(asking);
    setAsking(null);
  }, [asking]);

  return { isAsking: asking !== null, keepEditing, discardAndLeave };
}
