package expo.modules.careviaalarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Android forgets alarms when the phone restarts or the app is updated: set them again. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> AlarmScheduler.restore(context)
    }
  }
}
