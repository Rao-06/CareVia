import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';

import { callFromNotificationData } from '../logic/call-reminder';
import { openCallScreen } from '../logic/open-call-screen';

/**
 * While Carevia is open, a dose reminder marked as a call opens the simulated
 * call screen straight away (the normal notification still shows too).
 * Reminders tapped while Carevia is closed are handled in the root layout.
 */
export function CallReminderListener() {
  useEffect(() => {
    const subscription = Notifications.addNotificationReceivedListener((notification) => {
      const call = callFromNotificationData(notification.request.content.data);
      if (call) openCallScreen(call.doseTime);
    });
    return () => subscription.remove();
  }, []);
  return null;
}
