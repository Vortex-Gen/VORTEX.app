package com.vortex.app

import android.app.ActivityManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

class VortexAlarmMacroReceiver : BroadcastReceiver() {
    companion object {
        private const val TAG = "VortexAlarmMacroReceiver"
        private const val WAKE_LOCK_TIMEOUT_MS = 25000L
        private const val CRITICAL_RAM_THRESHOLD_MB = 450L
        private val activeWakeLocks = ConcurrentHashMap<String, PowerManager.WakeLock>()
        private val executionCounter = AtomicInteger(0)
    }

    override fun onReceive(context: Context, intent: Intent) {
        val startTime = SystemClock.elapsedRealtime()
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLockTag = "VORTEX::AlarmMacroWakeLock_${executionCounter.incrementAndGet()}"
        
        val wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
            wakeLockTag
        )

        try {
            wakeLock?.setReferenceCounted(false)
            wakeLock?.acquire(WAKE_LOCK_TIMEOUT_MS)
            if (wakeLock != null) {
                activeWakeLocks[wakeLockTag] = wakeLock
            }

            if (!checkSystemHealth(context)) {
                Log.w(TAG, "Device RAM critically low or thermal throttling active. Skipping non-essential macro execution.")
                return
            }

            val macroName = intent.getStringExtra("macroName") ?: "UnnamedMacro"
            val macroId = intent.getStringExtra("macroId") ?: "ID_${System.currentTimeMillis()}"
            val payload = intent.getStringExtra("payload") ?: "{}"
            val repeatCount = intent.getIntExtra("repeatCount", 0)
            val daysMask = intent.getIntExtra("daysMask", 0)
            val alarmHour = intent.getIntExtra("hour", -1)
            val alarmMinute = intent.getIntExtra("minute", -1)
            if (daysMask > 0 && alarmHour in 0..23 && alarmMinute in 0..59) {
                rescheduleNextMatchingDay(context, macroId, payload, alarmHour, alarmMinute, daysMask)
            }

            val eventData = JSONObject().apply {
                put("macroId", macroId)
                put("macroName", macroName)
                put("payload", payload)
                put("repeatCount", repeatCount)
                put("receivedTimestamp", System.currentTimeMillis())
                put("uptimeMs", SystemClock.elapsedRealtime())
            }

            persistMacroEventToInternalStorage(context, macroId, eventData)

            try {
                val reactApp = context.applicationContext as? ReactApplication
                val reactContext = reactApp?.reactNativeHost?.reactInstanceManager?.currentReactContext
                if (reactContext != null && reactContext.hasActiveCatalystInstance()) {
                    val map = Arguments.createMap().apply {
                        putString("macroId", macroId)
                        putString("macroName", macroName)
                        putString("payload", payload)
                    }
                    reactContext
                        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit("VORTEX_MACRO_TRIGGERED", map)
                }
            } catch (_: Exception) {}

            val serviceIntent = Intent(context, VortexHeadlessTaskService::class.java).apply {
                putExtra("macroId", macroId)
                putExtra("macroName", macroName)
                putExtra("payload", payload)
                putExtra("taskKey", "VortexMacroTask")
                putExtra("taskData", eventData.toString())
                putExtra("wakeLockTag", wakeLockTag)
            }

            var serviceStarted = false
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(serviceIntent)
                } else {
                    context.startService(serviceIntent)
                }
                HeadlessJsTaskService.acquireWakeLockNow(context)
                serviceStarted = true
            } catch (e: Exception) {
                Log.e(TAG, "Primary headless service start failed for macro: $macroName. Attempting fallback.", e)
            }

            if (!serviceStarted) {
                triggerSecondaryWorker(context, eventData)
            }

            val duration = SystemClock.elapsedRealtime() - startTime
            Log.d(TAG, "Macro receiver executed successfully in ${duration}ms for $macroName")

        } catch (e: Exception) {
            Log.e(TAG, "Critical unhandled exception in VortexAlarmMacroReceiver onReceive", e)
            triggerEmergencyFallbackLaunch(context, intent)
        } finally {
            cleanupWakeLock(wakeLockTag)
        }
    }

    private fun checkSystemHealth(context: Context): Boolean {
        return try {
            val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            
            val memInfo = ActivityManager.MemoryInfo()
            activityManager?.getMemoryInfo(memInfo)

            val freeMemoryMb = memInfo.availMem / (1024 * 1024)
            if (freeMemoryMb < CRITICAL_RAM_THRESHOLD_MB && memInfo.lowMemory) {
                Log.w(TAG, "RAM Low Warning: Free memory is ${freeMemoryMb}MB. Below threshold of ${CRITICAL_RAM_THRESHOLD_MB}MB.")
                false
            } else {
                true
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to evaluate system health metrics in receiver", e)
            true
        }
    }

    private fun persistMacroEventToInternalStorage(context: Context, macroId: String, eventData: JSONObject) {
        try {
            val vortexDir = File(context.filesDir, "VortexMacroLogs")
            if (!vortexDir.exists()) {
                vortexDir.mkdirs()
            }
            val logFile = File(vortexDir, "$macroId.json")
            logFile.writeText(eventData.toString())
        } catch (e: Exception) {
            Log.e(TAG, "Failed to persist macro execution event locally", e)
        }
    }

    private fun triggerSecondaryWorker(context: Context, eventData: JSONObject) {
        try {
            val fallbackIntent = Intent(context, VortexAccessibilityService::class.java).apply {
                action = "com.vortex.app.ACTION_TRIGGER_MACRO"
                putExtra("macroData", eventData.toString())
            }
            context.startService(fallbackIntent)
        } catch (e: Exception) {
            Log.e(TAG, "Secondary worker fallback failed completely", e)
            triggerEmergencyFallbackLaunch(context, Intent())
        }
    }

    private fun triggerEmergencyFallbackLaunch(context: Context, originalIntent: Intent) {
        try {
            val macroName = originalIntent.getStringExtra("macroName") ?: "EmergencyFallback"
            val payload = originalIntent.getStringExtra("payload") ?: "{}"
            
            val fallbackIntent = Intent(context, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra("triggeredMacro", macroName)
                putExtra("macroPayload", payload)
                putExtra("isEmergencyLaunch", true)
            }
            context.startActivity(fallbackIntent)
        } catch (e: Exception) {
            Log.e(TAG, "Catastrophic failure in emergency fallback launch", e)
        }
    }

    private fun cleanupWakeLock(tag: String) {
        try {
            val wakeLock = activeWakeLocks.remove(tag)
            if (wakeLock != null && wakeLock.isHeld) {
                wakeLock.release()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to release wakelock for tag: $tag", e)
        }
    }

    private fun rescheduleNextMatchingDay(
        context: Context,
        macroId: String,
        payload: String,
        hour: Int,
        minute: Int,
        daysMask: Int
    ) {
        try {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? android.app.AlarmManager ?: return
            val cal = java.util.Calendar.getInstance().apply {
                set(java.util.Calendar.HOUR_OF_DAY, hour)
                set(java.util.Calendar.MINUTE, minute)
                set(java.util.Calendar.SECOND, 0)
                set(java.util.Calendar.MILLISECOND, 0)
                add(java.util.Calendar.DAY_OF_YEAR, 1)
                for (step in 0 until 7) {
                    val dayBit = 1 shl (get(java.util.Calendar.DAY_OF_WEEK) - 1)
                    if ((daysMask and dayBit) != 0) break
                    add(java.util.Calendar.DAY_OF_YEAR, 1)
                }
            }
            val nextIntent = Intent(context, VortexAlarmMacroReceiver::class.java).apply {
                putExtra("macroId", macroId)
                putExtra("macroName", macroId)
                putExtra("payload", payload)
                putExtra("hour", hour)
                putExtra("minute", minute)
                putExtra("daysMask", daysMask)
            }
            val pi = android.app.PendingIntent.getBroadcast(
                context,
                macroId.hashCode(),
                nextIntent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
            } else {
                am.setExact(android.app.AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
            }
        } catch (_: Exception) {}
    }
}
