package expo.modules.careviaalarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/** One medicine alarm: when it rings and what it says. Nothing here is medical advice. */
data class CareviaAlarm(
  val id: String,
  val fireAt: Long,
  val title: String,
  val body: String,
  /** Dose ids (comma separated) and their planned time, so Taken / Skip can record them. */
  val doseIds: String,
  val doseTime: String,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id).put("fireAt", fireAt).put("title", title).put("body", body)
    .put("doseIds", doseIds).put("doseTime", doseTime)

  fun putInto(intent: Intent): Intent = intent
    .putExtra(EXTRA_ID, id).putExtra(EXTRA_TITLE, title).putExtra(EXTRA_BODY, body)
    .putExtra(EXTRA_DOSE_IDS, doseIds).putExtra(EXTRA_DOSE_TIME, doseTime)

  companion object {
    const val EXTRA_ID = "carevia.alarm.id"
    const val EXTRA_TITLE = "carevia.alarm.title"
    const val EXTRA_BODY = "carevia.alarm.body"
    const val EXTRA_DOSE_IDS = "carevia.alarm.doseIds"
    const val EXTRA_DOSE_TIME = "carevia.alarm.doseTime"

    fun fromJson(o: JSONObject) = CareviaAlarm(
      id = o.getString("id"),
      fireAt = o.getLong("fireAt"),
      title = o.optString("title"),
      body = o.optString("body"),
      doseIds = o.optString("doseIds"),
      doseTime = o.optString("doseTime"),
    )

    fun fromIntent(intent: Intent): CareviaAlarm? {
      val id = intent.getStringExtra(EXTRA_ID) ?: return null
      return CareviaAlarm(
        id = id,
        fireAt = 0L,
        title = intent.getStringExtra(EXTRA_TITLE) ?: "Medicine reminder",
        body = intent.getStringExtra(EXTRA_BODY) ?: "",
        doseIds = intent.getStringExtra(EXTRA_DOSE_IDS) ?: "",
        doseTime = intent.getStringExtra(EXTRA_DOSE_TIME) ?: "",
      )
    }
  }
}

/**
 * Sets medicine alarms with Android's AlarmManager. setAlarmClock is used when
 * exact alarms are allowed: it rings on time even when the phone is idle and
 * shows the alarm icon. The planned alarms are kept so they can be cancelled,
 * and set again after the phone restarts (BootReceiver).
 */
object AlarmScheduler {
  const val ACTION_RING = "expo.modules.careviaalarm.RING"
  private const val PREFS = "carevia_ringing_alarms"
  private const val KEY_ALARMS = "alarms"

  /** Replaces every planned alarm with `alarms`. */
  fun replaceAll(context: Context, alarms: List<CareviaAlarm>) {
    cancelAll(context)
    val now = System.currentTimeMillis()
    val upcoming = alarms.filter { it.fireAt > now }
    save(context, upcoming)
    upcoming.forEach { set(context, it) }
  }

  /** A one-off alarm (the "Send a test reminder" button): not kept, not set again after a restart. */
  fun setOnce(context: Context, alarm: CareviaAlarm) = set(context, alarm)

  fun cancelAll(context: Context) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    load(context).forEach { manager.cancel(ringIntent(context, it)) }
    save(context, emptyList())
  }

  /** After a restart: set the stored alarms that are still in the future. */
  fun restore(context: Context) {
    val now = System.currentTimeMillis()
    load(context).filter { it.fireAt > now }.forEach { set(context, it) }
  }

  fun canRingOnTime(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return manager.canScheduleExactAlarms()
  }

  private fun set(context: Context, alarm: CareviaAlarm) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val ring = ringIntent(context, alarm)
    try {
      if (canRingOnTime(context)) {
        val show = RingingAlarm.openAppIntent(context, "open", alarm)
        manager.setAlarmClock(AlarmManager.AlarmClockInfo(alarm.fireAt, show), ring)
      } else {
        // Without the "Alarms & reminders" permission Android may ring a little late.
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.fireAt, ring)
      }
    } catch (e: SecurityException) {
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alarm.fireAt, ring)
    }
  }

  private fun ringIntent(context: Context, alarm: CareviaAlarm): PendingIntent {
    val intent = alarm.putInto(Intent(context, AlarmReceiver::class.java).setAction(ACTION_RING))
    return PendingIntent.getBroadcast(
      context,
      alarm.id.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun save(context: Context, alarms: List<CareviaAlarm>) {
    val array = JSONArray()
    alarms.forEach { array.put(it.toJson()) }
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_ALARMS, array.toString()).apply()
  }

  private fun load(context: Context): List<CareviaAlarm> {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ALARMS, null) ?: return emptyList()
    return try {
      val array = JSONArray(raw)
      (0 until array.length()).map { CareviaAlarm.fromJson(array.getJSONObject(it)) }
    } catch (e: Exception) {
      emptyList()
    }
  }
}
