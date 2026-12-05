package expo.modules.careviaalarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Rings an alarm at its time, and silences it when the patient presses Stop. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      AlarmScheduler.ACTION_RING -> CareviaAlarm.fromIntent(intent)?.let { RingingAlarm.show(context, it) }
      RingingAlarm.ACTION_STOP -> intent.getStringExtra(CareviaAlarm.EXTRA_ID)?.let { RingingAlarm.stop(context, it) }
    }
  }
}
