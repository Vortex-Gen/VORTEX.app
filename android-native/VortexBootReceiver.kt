package com.vortex.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class VortexBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        try {
            VortexMiuiGuardian.scheduleServiceKeepAlive(context)
            if (!VortexMiuiGuardian.canDrawOverlays(context)) return
            val serviceIntent = Intent(context, VortexFloatingService::class.java).apply {
                action = "ACTION_START_ORB"
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
        } catch (_: Throwable) {
        }
    }
}
