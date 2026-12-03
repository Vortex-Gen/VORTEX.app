package com.vortex.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class VortexBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val serviceIntent = Intent(context, VortexFloatingService::class.java)
        serviceIntent.action = "ACTION_START_ORB"
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
            VortexMiuiGuardian.scheduleServiceKeepAlive(context)
        } catch (_: Exception) {
        }
    }
}
