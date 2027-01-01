package com.elvett.app

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Local Android notifications used by MeowPack: periodic trending-app picks
 * with artwork and download/install progress for the download pipeline.
 */
object MeowPackNotifications {
    const val EXTRA_TAP_TYPE = "meowpack_tap_type"
    const val EXTRA_APP_ID = "meowpack_app_id"

    private const val TRENDING_CHANNEL = "meowpack_trending"
    private const val DOWNLOAD_CHANNEL = "meowpack_downloads"
    private const val PREFS = "meowpack_notifications"
    private const val KEY_QUEUE = "trending_queue"
    private const val KEY_INTERVAL = "trending_interval_minutes"
    private const val KEY_NEXT_AT = "trending_next_at"
    private const val TAG_TRENDING = "trending"
    private const val TAG_DOWNLOAD = "download"

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(
            NotificationChannel(
                TRENDING_CHANNEL,
                "Trending apps",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = "Occasional picks from trending MeowPack apps"
                enableVibration(true)
            },
        )
        manager.createNotificationChannel(
            NotificationChannel(
                DOWNLOAD_CHANNEL,
                "Downloads & installs",
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Download and install progress for apps"
                setShowBadge(false)
            },
        )
    }

    fun showTrending(context: Context, payload: Map<*, *>) {
        ensureChannels(context)
        if (!areEnabled(context)) return
        val title = payload["title"]?.toString().orEmpty().ifBlank { "Trending on MeowPack" }
        val body = payload["body"]?.toString().orEmpty()
        val appId = payload["appId"]?.toString().orEmpty()
        val imagePath = payload["imagePath"]?.toString().orEmpty()
        val bitmap = decodeSampledBitmap(imagePath)

        val collapsedText = body.lineSequence().firstOrNull()?.trim().orEmpty().take(140)
        val style = if (bitmap != null) {
            NotificationCompat.BigPictureStyle()
                .bigPicture(bitmap)
                .bigLargeIcon(null as Bitmap?)
                .setBigContentTitle(title)
                .setSummaryText(body)
        } else {
            NotificationCompat.BigTextStyle().bigText(body).setBigContentTitle(title)
        }
        val builder = NotificationCompat.Builder(context, TRENDING_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_meowpack)
            .setContentTitle(title)
            .setContentText(collapsedText)
            .setStyle(style)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true)
            .setContentIntent(tapIntent(context, "trending", appId))
        notifySafely(
            context,
            TAG_TRENDING,
            (if (appId.isNotEmpty()) appId else title).hashCode(),
            builder.build(),
        )
    }

    fun showDownload(context: Context, args: Map<*, *>) {
        ensureChannels(context)
        if (!areEnabled(context)) return
        val rawId = args["id"]?.toString().orEmpty()
        if (rawId.isEmpty()) return
        val title = args["title"]?.toString().orEmpty().ifBlank { "MeowPack download" }
        val text = args["text"]?.toString().orEmpty()
        val progress = (args["progress"] as? Number)?.toInt() ?: -1
        val ongoing = args["ongoing"] == true

        val builder = NotificationCompat.Builder(context, DOWNLOAD_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_meowpack)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setOnlyAlertOnce(true)
            .setOngoing(ongoing)
            .setAutoCancel(!ongoing)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(tapIntent(context, "download", ""))
        if (progress in 0..100) {
            builder.setProgress(100, progress, false)
        } else {
            builder.setProgress(0, 0, true)
        }
        notifySafely(context, TAG_DOWNLOAD, rawId.hashCode(), builder.build())
    }

    fun cancelDownload(context: Context, rawId: String) {
        if (rawId.isEmpty()) return
        try {
            NotificationManagerCompat.from(context).cancel(TAG_DOWNLOAD, rawId.hashCode())
        } catch (_: Exception) {
        }
    }

    fun scheduleTrending(context: Context, args: Map<*, *>) {
        val notifications = args["notifications"] as? List<*> ?: emptyList<Any?>()
        val intervalMinutes = ((args["intervalMinutes"] as? Number)?.toLong() ?: 720L).coerceAtLeast(15L)
        val firstDelayMinutes = ((args["firstDelayMinutes"] as? Number)?.toLong() ?: 60L).coerceAtLeast(1L)

        val array = JSONArray()
        for (item in notifications) {
            if (item !is Map<*, *>) continue
            val obj = JSONObject()
            obj.put("title", item["title"]?.toString().orEmpty())
            obj.put("body", item["body"]?.toString().orEmpty())
            obj.put("imagePath", item["imagePath"]?.toString().orEmpty())
            obj.put("appId", item["appId"]?.toString().orEmpty())
            array.put(obj)
        }
        val prefs = prefs(context)
        prefs.edit()
            .putString(KEY_QUEUE, array.toString())
            .putLong(KEY_INTERVAL, intervalMinutes)
            .apply()
        // Keep an existing future alarm so opening the app does not postpone it.
        ensureNextAlarm(context, firstDelayMinutes)
    }

    fun trendingStatus(context: Context): Map<String, Any?> {
        val prefs = prefs(context)
        val pending = parseQueue(prefs.getString(KEY_QUEUE, null)).length()
        val nextAt = prefs.getLong(KEY_NEXT_AT, 0L)
        return mapOf(
            "pending" to pending,
            "nextAt" to if (nextAt > 0L) nextAt else null,
            "enabled" to areEnabled(context),
        )
    }

    fun deliverNextTrending(context: Context) {
        val prefs = prefs(context)
        val queue = parseQueue(prefs.getString(KEY_QUEUE, null))
        val intervalMinutes = prefs.getLong(KEY_INTERVAL, 720L).coerceAtLeast(15L)
        if (queue.length() == 0) {
            prefs.edit().remove(KEY_NEXT_AT).apply()
            return
        }
        val now = System.currentTimeMillis()
        if (!areEnabled(context)) {
            scheduleNext(context, now + intervalMinutes * 60_000L)
            return
        }
        val first = queue.optJSONObject(0)
        val rotated = JSONArray()
        for (index in 1 until queue.length()) rotated.put(queue.get(index))
        if (first != null) rotated.put(first)
        prefs.edit().putString(KEY_QUEUE, rotated.toString()).apply()

        if (first != null) {
            showTrending(
                context,
                mapOf(
                    "title" to first.optString("title"),
                    "body" to first.optString("body"),
                    "imagePath" to first.optString("imagePath"),
                    "appId" to first.optString("appId"),
                ),
            )
        }
        scheduleNext(context, now + intervalMinutes * 60_000L)
    }

    fun rescheduleAfterBoot(context: Context) {
        val prefs = prefs(context)
        val queue = parseQueue(prefs.getString(KEY_QUEUE, null))
        if (queue.length() == 0) return
        val stored = prefs.getLong(KEY_NEXT_AT, 0L)
        val intervalMinutes = prefs.getLong(KEY_INTERVAL, 720L).coerceAtLeast(15L)
        val now = System.currentTimeMillis()
        val trigger = if (stored > now + 60_000L) stored else now + intervalMinutes * 60_000L
        scheduleNext(context, trigger)
    }

    private fun ensureNextAlarm(context: Context, firstDelayMinutes: Long) {
        val prefs = prefs(context)
        val now = System.currentTimeMillis()
        val existing = prefs.getLong(KEY_NEXT_AT, 0L)
        if (existing > now + 30_000L) return
        if (parseQueue(prefs.getString(KEY_QUEUE, null)).length() == 0) return
        scheduleNext(context, now + firstDelayMinutes * 60_000L)
    }

    private fun scheduleNext(context: Context, triggerAt: Long) {
        val prefs = prefs(context)
        prefs.edit().putLong(KEY_NEXT_AT, triggerAt).apply()
        val intent = Intent(context, TrendingNotificationReceiver::class.java).apply {
            action = TrendingNotificationReceiver.ACTION_TICK
        }
        val pending = PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            } else {
                alarm.set(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            }
        } catch (_: Exception) {
        }
    }

    fun areEnabled(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (androidx.core.content.ContextCompat.checkSelfPermission(
                    context,
                    android.Manifest.permission.POST_NOTIFICATIONS,
                ) != android.content.pm.PackageManager.PERMISSION_GRANTED
            ) {
                return false
            }
        }
        return try {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        } catch (_: Exception) {
            true
        }
    }

    private fun notifySafely(context: Context, tag: String, id: Int, notification: Notification) {
        try {
            NotificationManagerCompat.from(context).notify(tag, id, notification)
        } catch (_: SecurityException) {
        } catch (_: Exception) {
        }
    }

    private fun tapIntent(context: Context, type: String, appId: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_TAP_TYPE, type)
            if (appId.isNotEmpty()) putExtra(EXTRA_APP_ID, appId)
        }
        return PendingIntent.getActivity(
            context,
            ("$type:$appId").hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun parseQueue(raw: String?): JSONArray {
        if (raw.isNullOrEmpty()) return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
    }

    private fun decodeSampledBitmap(path: String): Bitmap? {
        if (path.isBlank()) return null
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(path, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            var sample = 1
            while (bounds.outWidth / sample > 1080 || bounds.outHeight / sample > 1080) {
                sample *= 2
            }
            val options = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            BitmapFactory.decodeFile(path, options)
        } catch (_: Exception) {
            null
        }
    }
}
