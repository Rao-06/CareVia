import { apiRequest, isBackendConfigured } from '@/services/api';

/**
 * Reminder emails, sent by the Carevia server (through Brevo) at each dose
 * time while the dose is not marked yet. Off unless the patient turns them on.
 * `available` is false when the server cannot send email, so the screen does
 * not offer a switch that would do nothing.
 */
export interface EmailReminderPreferences {
  doseReminders: boolean;
  available: boolean;
  /** Where the emails go: the account's own email. */
  email: string;
}

export const emailReminders = {
  /** Null without a Carevia server (preview mode): there is nothing to send emails. */
  async load(): Promise<EmailReminderPreferences | null> {
    if (!isBackendConfigured()) return null;
    return apiRequest<EmailReminderPreferences>('GET', '/email-preferences');
  },

  save(doseReminders: boolean): Promise<EmailReminderPreferences> {
    return apiRequest<EmailReminderPreferences>('PUT', '/email-preferences', { json: { doseReminders } });
  },
};
