package com.srajan.waitless

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

private const val RING = "com.srajan.waitless.RING"
private const val QUIET = "com.srajan.waitless.QUIET"
private const val NOTE_ID = 1
private const val RING_FOR_MS = 60_000L
private val VIBRATION = longArrayOf(0, 600, 400, 600)

/** One saved "My turn" alert. [at] is the clock time in milliseconds. */
data class TurnAlert(val placeId: String, val name: String, val at: Long) {

    companion object {
        private fun prefs(context: Context) = context.getSharedPreferences("turn", Context.MODE_PRIVATE)
        private fun alarms(context: Context) = context.getSystemService(AlarmManager::class.java)

        private fun intent(context: Context, action: String) = PendingIntent.getBroadcast(
            context, 0, Intent(context, TurnReceiver::class.java).setAction(action),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        fun canNotify(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

        fun canRingOnTime(context: Context) = Build.VERSION.SDK_INT < 31 || alarms(context).canScheduleExactAlarms()

        /** The alert that has not rung yet. */
        fun saved(context: Context): TurnAlert? = last(context)?.takeIf { it.at > System.currentTimeMillis() }

        fun last(context: Context): TurnAlert? = with(prefs(context)) {
            TurnAlert(getString("placeId", null) ?: return null, getString("name", "").orEmpty(), getLong("at", 0))
        }

        fun set(context: Context, alert: TurnAlert) {
            prefs(context).edit().putString("placeId", alert.placeId).putString("name", alert.name)
                .putLong("at", alert.at).apply()
            // An alarm clock alarm is on time even when the phone is asleep.
            alarms(context).setAlarmClock(
                AlarmManager.AlarmClockInfo(alert.at, openPlace(context, alert)), intent(context, RING),
            )
        }

        fun cancel(context: Context) {
            alarms(context).cancel(intent(context, RING))
            prefs(context).edit().clear().apply()
        }

        fun quietLater(context: Context) =
            alarms(context).set(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + RING_FOR_MS, intent(context, QUIET))

        fun openPlace(context: Context, alert: TurnAlert): PendingIntent = PendingIntent.getActivity(
            context, 0,
            Intent(Intent.ACTION_VIEW, Uri.Builder().scheme("waitless").authority("place").appendPath(alert.placeId).build())
                .setClass(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}

class TurnReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            RING -> TurnAlert.last(context)?.let { show(context, it, ring = true); TurnAlert.quietLater(context) }
            QUIET -> silence(context)
            // A restart clears every alarm.
            Intent.ACTION_BOOT_COMPLETED -> TurnAlert.saved(context)?.let {
                if (TurnAlert.canRingOnTime(context)) TurnAlert.set(context, it)
            }
        }
    }

    /** Stops the sound after a minute but keeps the message, unless the user has already seen it. */
    private fun silence(context: Context) {
        val notes = context.getSystemService(NotificationManager::class.java)
        if (notes.activeNotifications.none { it.id == NOTE_ID }) return
        notes.cancel(NOTE_ID)
        TurnAlert.last(context)?.let { show(context, it, ring = false) }
    }

    private fun show(context: Context, alert: TurnAlert, ring: Boolean) {
        val sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        val notes = context.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            notes.createNotificationChannel(
                NotificationChannel("my_turn", "My turn", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "Rings when your turn is near"
                    setSound(sound, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
                    enableVibration(true)
                    vibrationPattern = VIBRATION
                },
            )
            notes.createNotificationChannel(
                NotificationChannel("my_turn_quiet", "My turn, after ringing", NotificationManager.IMPORTANCE_LOW),
            )
        }
        val note = NotificationCompat.Builder(context, if (ring) "my_turn" else "my_turn_quiet")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Your turn is near")
            .setContentText("${alert.name}: estimated from the queue when you set this alert.")
            .setContentIntent(TurnAlert.openPlace(context, alert))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(if (ring) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_LOW)
        if (ring) note.setSound(sound, AudioManager.STREAM_ALARM).setVibrate(VIBRATION)
        notes.notify(
            NOTE_ID,
            // Insistent: the sound repeats until the user opens or clears the message.
            note.build().apply { if (ring) flags = flags or NotificationCompat.FLAG_INSISTENT },
        )
    }
}
