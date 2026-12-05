package com.vortex.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class VortexHeadlessTaskService : HeadlessJsTaskService() {
    companion object {
        private const val CHANNEL_ID = "vortex_headless_macro"
        private const val NOTIF_ID = 5031
    }

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "VORTEX Background Macros",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
        val notif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("VORTEX Macro Running")
            .setContentText("Executing scheduled background task")
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
        val extras = intent?.extras ?: return null
        val data = Arguments.fromBundle(extras)
        data.putString("macroId", extras.getString("macroId") ?: "")
        data.putString("macroName", extras.getString("macroName") ?: "")
        data.putString("payload", extras.getString("payload") ?: "{}")
        return HeadlessJsTaskConfig(
            "VortexMacroHeadlessTask",
            data,
            30000L,
            true
        )
    }
}
