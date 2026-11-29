import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme';
import { timeOfDayToDate, toTimeOfDay } from '@/utils/time';

import { GlassButton } from './glass-button';
import { GlassModal } from './glass-modal';

interface PendingPick {
  title: string;
  onPick: (time: string) => void;
}

/**
 * Opens a time picker and returns the chosen time as 'HH:mm'.
 * Android uses the system clock dialog; iOS shows a large spinner in a
 * GlassModal. Render `modal` somewhere in the screen for iOS.
 */
export function useTimePicker() {
  const { colors } = useAppTheme();
  const [pending, setPending] = useState<PendingPick | null>(null);
  const [draft, setDraft] = useState<Date>(new Date());

  const open = (title: string, initial: string, onPick: (time: string) => void) => {
    const value = timeOfDayToDate(initial);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'time',
        is24Hour: false,
        onValueChange: (_event, date) => onPick(toTimeOfDay(date)),
      });
      return;
    }
    setDraft(value);
    setPending({ title, onPick });
  };

  const modal =
    Platform.OS === 'android' ? null : (
      <GlassModal
        visible={pending !== null}
        title={pending?.title ?? ''}
        closeLabel="Cancel"
        onClose={() => setPending(null)}
        actions={
          <GlassButton
            title="Use this time"
            onPress={() => {
              pending?.onPick(toTimeOfDay(draft));
              setPending(null);
            }}
          />
        }>
        <View style={styles.picker}>
          <DateTimePicker
            value={draft}
            mode="time"
            display="spinner"
            textColor={colors.text}
            onValueChange={(_event, date) => setDraft(date)}
          />
        </View>
      </GlassModal>
    );

  return { open, modal };
}

const styles = StyleSheet.create({
  picker: {
    alignItems: 'center',
  },
});
