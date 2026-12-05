package com.vortex.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.facebook.react.ReactApplication

class VortexVoiceSessionService : Service() {

    companion object {
        private const val CHANNEL_ID = "vortex_voice_session"
        private const val NOTIF_ID = 5021
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "VORTEX Voice Session",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
        val notif: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("VORTEX Voice Engine")
            .setContentText("16kHz PCM ring-buffer active")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            startForeground(
                NOTIF_ID,
                notif,
                android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            )
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val wakewordDir = intent?.getStringExtra("wakewordDir") ?: "/storage/emulated/0/Vortex/model/wakeword"
        val sttDir = intent?.getStringExtra("sttDir") ?: "/storage/emulated/0/Vortex/model/stt"
        val reactApp = application as? ReactApplication
        val ctx = reactApp?.reactNativeHost?.reactInstanceManager?.currentReactContext as? com.facebook.react.bridge.ReactApplicationContext
        if (ctx != null) {
            VortexVoiceEngine.startZeroBeepLoop(ctx, wakewordDir, sttDir)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        VortexVoiceEngine.stopZeroBeepLoop()
        super.onDestroy()
    }
}
