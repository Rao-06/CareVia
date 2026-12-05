package expo.modules.careviaalarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build

/**
 * The ringing notification. Its sound repeats (FLAG_INSISTENT) at the phone's
 * alarm volume until the patient presses Taken, Skip or Stop, taps it, or
 * after RING_MINUTES. It never records a dose by itself: Taken and Skip open
 * Carevia, which records the patient's choice.
 */
object RingingAlarm {
  private const val CHANNEL_ID = "carevia-ringing-alarms"
  private const val RING_MINUTES = 10L
  const val ACTION_STOP = "expo.modules.careviaalarm.STOP"

  fun show(context: Context, alarm: CareviaAlarm) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    ensureChannel(manager)

    val builder = newBuilder(context)

    val open = openAppIntent(context, "open", alarm)
    builder
      .setSmallIcon(smallIcon(context))
      .setColor(0xFF075943.toInt())
      .setContentTitle(alarm.title)
      .setContentText(alarm.body)
      .setCategory(Notification.CATEGORY_ALARM)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setOngoing(true)
      // Tapping opens Carevia's alarm screen, which asks Taken or Skip and then silences it.
      .setAutoCancel(false)
      .setContentIntent(open)
      // Wakes the screen and shows the alarm straight away, also on the lock screen.
      .setFullScreenIntent(open, true)
      .addAction(action(context, "Taken", openAppIntent(context, "taken", alarm)))
      .addAction(action(context, "Skip", openAppIntent(context, "skipped", alarm)))
      .addAction(action(context, "Stop", stopIntent(context, alarm)))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) builder.setTimeoutAfter(RING_MINUTES * 60_000)

    val notification = builder.build()
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    manager.notify(notificationId(alarm.id), notification)
  }

  fun stop(context: Context, id: String) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.cancel(notificationId(id))
  }

  /** Opens Carevia through its own link: carevia://alarm-action?action=…&id=…&doseIds=…&doseTime=…&title=…&body=… */
  fun openAppIntent(context: Context, action: String, alarm: CareviaAlarm): PendingIntent {
    val uri = Uri.Builder()
      .scheme(appScheme(context))
      .authority("alarm-action")
      .appendQueryParameter("action", action)
      .appendQueryParameter("id", alarm.id)
      .appendQueryParameter("doseIds", alarm.doseIds)
      .appendQueryParameter("doseTime", alarm.doseTime)
      .appendQueryParameter("title", alarm.title)
      .appendQueryParameter("body", alarm.body)
      .build()
    val intent = Intent(Intent.ACTION_VIEW, uri)
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      "${alarm.id}|$action".hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun stopIntent(context: Context, alarm: CareviaAlarm): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java)
      .setAction(ACTION_STOP)
      .putExtra(CareviaAlarm.EXTRA_ID, alarm.id)
    return PendingIntent.getBroadcast(
      context,
      "${alarm.id}|stop".hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  @Suppress("DEPRECATION")
  private fun newBuilder(context: Context): Notification.Builder {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) return Notification.Builder(context, CHANNEL_ID)
    // Android 7: no channels, so the sound and priority go on the notification itself.
    return Notification.Builder(context)
      .setSound(alarmSound(), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
      .setPriority(Notification.PRIORITY_MAX)
      .setVibrate(VIBRATION)
  }

  private fun action(@Suppress("UNUSED_PARAMETER") context: Context, title: String, intent: PendingIntent): Notification.Action =
    Notification.Action.Builder(null as android.graphics.drawable.Icon?, title, intent).build()

  private fun ensureChannel(manager: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(CHANNEL_ID, "Medicine alarms (ringing)", NotificationManager.IMPORTANCE_HIGH)
    channel.description = "Medicine alarms that ring at alarm volume until you answer them."
    channel.setSound(
      alarmSound(),
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build(),
    )
    channel.enableVibration(true)
    channel.vibrationPattern = VIBRATION
    channel.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
    manager.createNotificationChannel(channel)
  }

  private val VIBRATION = longArrayOf(0, 800, 400, 800, 400, 800)

  private fun alarmSound(): Uri =
    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

  /** The monochrome icon expo-notifications adds (app.json), else the app icon. */
  private fun smallIcon(context: Context): Int {
    val id = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (id != 0) id else context.applicationInfo.icon
  }

  /** "carevia" (app.json "scheme"), read from the app so this module has no hard-coded name. */
  private fun appScheme(context: Context): String {
    val id = context.resources.getIdentifier("carevia_alarm_scheme", "string", context.packageName)
    return if (id != 0) context.getString(id) else "carevia"
  }

  private fun notificationId(id: String): Int = "carevia-alarm|$id".hashCode()
}
