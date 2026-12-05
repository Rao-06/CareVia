import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText, GlassCard, NoticeBanner, SettingsList } from '@/components/ui';
import { SwitchRow } from '@/components/ui/switch-row';
import { ApiError } from '@/services/api';
import { spacing, useAppTheme } from '@/theme';

import { emailReminders, type EmailReminderPreferences } from '../services/email-reminders';

type State =
  | { kind: 'loading' }
  | { kind: 'none' }
  | { kind: 'ready'; prefs: EmailReminderPreferences }
  | { kind: 'error'; message: string };

const message = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Email reminder settings could not be loaded. Please try again.';

/**
 * "Email me at medicine times": a server setting, so it works even when this
 * phone is off or Carevia is closed. Hidden without a Carevia server.
 */
export function EmailRemindersCard() {
  const { colors } = useAppTheme();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    emailReminders
      .load()
      .then((prefs) => active && setState(prefs ? { kind: 'ready', prefs } : { kind: 'none' }))
      .catch((error: unknown) => active && setState({ kind: 'error', message: message(error) }));
    return () => {
      active = false;
    };
  }, []);

  if (state.kind === 'none') return null;

  const toggle = async (on: boolean) => {
    setSaving(true);
    setSaveError(null);
    try {
      setState({ kind: 'ready', prefs: await emailReminders.save(on) });
    } catch (error) {
      setSaveError(message(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassCard>
      <AppText variant="heading">Email reminders</AppText>
      {state.kind === 'loading' ? (
        <View style={styles.row}>
          <ActivityIndicator color={colors.emerald} />
          <AppText variant="caption" color="textSecondary">
            Checking…
          </AppText>
        </View>
      ) : state.kind === 'error' ? (
        <NoticeBanner tone="danger" message={state.message} />
      ) : !state.prefs.available ? (
        <AppText color="textSecondary">Email reminders are not available on this Carevia server yet.</AppText>
      ) : (
        <>
          <SettingsList>
            <SwitchRow
              label="Email me at medicine times"
              description={`Carevia's server emails ${state.prefs.email} when a dose is due and not marked yet. The email names the medicine. Works even when this phone is off.`}
              value={state.prefs.doseReminders}
              disabled={saving}
              onChange={toggle}
            />
          </SettingsList>
          {saveError ? <NoticeBanner tone="danger" message={saveError} /> : null}
          <AppText variant="caption" color="textSecondary">
            An email is only a reminder: mark each dose in Carevia. Emails can arrive a minute or two late.
          </AppText>
        </>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
