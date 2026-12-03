package com.vortex.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.util.Log

class VortexBootReceiver : BroadcastReceiver() {
    companion object {
        private const val TAG = "VortexBootReceiver"
        private const val WAKE_LOCK_TIMEOUT_MS = 10000L
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_LOCKED_BOOT_COMPLETED) {
            return
        }

        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "Vortex:BootReceiverWakeLock"
        )

        try {
            wakeLock?.acquire(WAKE_LOCK_TIMEOUT_MS)

            val serviceIntent = Intent(context, VortexFloatingService::class.java).apply {
                putExtra("action_source", action)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    context.startForegroundService(serviceIntent)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to start foreground service from boot receiver", e)
                    try {
                        context.startService(serviceIntent)
                    } catch (innerException: Exception) {
                        Log.e(TAG, "Fallback startService also failed", innerException)
                    }
                }
            } else {
                try {
                    context.startService(serviceIntent)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to start legacy service from boot receiver", e)
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Critical error handling boot broadcast", e)
        } finally {
            try {
                if (wakeLock != null && wakeLock.isHeld) {
                    wakeLock.release()
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to release wake lock", e)
            }
        }
    }
}
