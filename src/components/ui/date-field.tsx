import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme';
import { formatLongDate, fromIsoDate, toIsoDate } from '@/utils/date';

import { GlassButton } from './glass-button';
import { GlassModal } from './glass-modal';
import { PressableField } from './pressable-field';

export interface DateFieldProps {
  label: string;
  /** Selected date as YYYY-MM-DD (local calendar date), or null. */
  value: string | null;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  minimumDate?: Date;
  maximumDate?: Date;
  /** Date the picker opens on when no value is set. */
  initialPickerDate?: Date;
}

/**
 * Date selector. Android uses the system calendar dialog; iOS shows a large
 * spinner inside a GlassModal, which is easier to use than the compact picker.
 */
export function DateField({
  label,
  value,
  onChange,
  placeholder = 'Choose a date',
  hint,
  error,
  minimumDate,
  maximumDate,
  initialPickerDate,
}: DateFieldProps) {
  const { colors } = useAppTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(new Date());

  const startDate = value ? fromIsoDate(value) : (initialPickerDate ?? maximumDate ?? new Date());

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: startDate,
        mode: 'date',
        minimumDate,
        maximumDate,
        onValueChange: (_event, date) => onChange(toIsoDate(date)),
      });
      return;
    }
    setDraft(startDate);
    setIosOpen(true);
  };

  return (
    <>
      <PressableField
        label={label}
        value={value ? formatLongDate(value) : null}
        placeholder={placeholder}
        icon="calendar-outline"
        hint={hint}
        error={error}
        onPress={open}
      />
      {Platform.OS !== 'android' ? (
        <GlassModal
          visible={iosOpen}
          title={label}
          closeLabel="Cancel"
          onClose={() => setIosOpen(false)}
          actions={
            <GlassButton
              title="Use this date"
              onPress={() => {
                onChange(toIsoDate(draft));
                setIosOpen(false);
              }}
            />
          }>
          <View style={styles.picker}>
            <DateTimePicker
              value={draft}
              mode="date"
              display="spinner"
              minimumDate={minimumDate}
              maximumDate={maximumDate}
              textColor={colors.text}
              onValueChange={(_event, date) => setDraft(date)}
            />
          </View>
        </GlassModal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  picker: {
    alignItems: 'center',
  },
});
