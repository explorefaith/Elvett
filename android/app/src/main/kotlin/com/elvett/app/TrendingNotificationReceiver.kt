package com.elvett.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class TrendingNotificationReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null) return
        when (intent?.action) {
            ACTION_TICK -> MeowPackNotifications.deliverNextTrending(context)
            Intent.ACTION_BOOT_COMPLETED -> MeowPackNotifications.rescheduleAfterBoot(context)
        }
    }

    companion object {
        const val ACTION_TICK = "com.elvett.app.ACTION_TRENDING_TICK"
    }
}
