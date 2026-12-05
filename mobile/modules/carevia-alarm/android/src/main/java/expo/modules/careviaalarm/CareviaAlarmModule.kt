package expo.modules.careviaalarm

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JavaScript side: src/features/reminders/services/ringing-alarm.ts */
class CareviaAlarmModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CareviaAlarm")

    /** Replaces every planned medicine alarm. Returns how many were set. */
    AsyncFunction("schedule") { alarms: List<Map<String, Any?>> ->
      val parsed = alarms.mapNotNull { toAlarm(it) }
      AlarmScheduler.replaceAll(context, parsed)
      parsed.size
    }

    /** Rings once after `seconds`, for the "Send a test" button. */
    AsyncFunction("ringTest") { seconds: Int, title: String, body: String ->
      val fireAt = System.currentTimeMillis() + seconds.coerceIn(1, 60) * 1000L
      AlarmScheduler.setOnce(context, CareviaAlarm("test-$fireAt", fireAt, title, body, "", ""))
    }

    AsyncFunction("cancelAll") { AlarmScheduler.cancelAll(context) }

    AsyncFunction("stop") { id: String -> RingingAlarm.stop(context, id) }

    Function("canRingOnTime") { AlarmScheduler.canRingOnTime(context) }
  }

  private fun toAlarm(map: Map<String, Any?>): CareviaAlarm? {
    val id = map["id"] as? String ?: return null
    val fireAt = (map["fireAt"] as? Number)?.toLong() ?: return null
    return CareviaAlarm(
      id = id,
      fireAt = fireAt,
      title = map["title"] as? String ?: "Medicine reminder",
      body = map["body"] as? String ?: "",
      doseIds = map["doseIds"] as? String ?: "",
      doseTime = map["doseTime"] as? String ?: "",
    )
  }
}
