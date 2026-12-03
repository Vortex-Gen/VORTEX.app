package com.vortex.app

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class VortexMemoryArbiter(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VortexMemoryArbiter"

    @ReactMethod
    fun getSystemTelemetry(promise: Promise) {
        try {
            promise.resolve(getSystemTelemetryMap(reactContext))
        } catch (e: Exception) {
            promise.reject("MEM_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun startMonitoring() {
        Companion.startMonitoring(reactContext)
    }

    @ReactMethod
    fun stopMonitoring() {
        Companion.stopMonitoring()
    }

    companion object {
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        private var monitorJob: Job? = null
        private const val CRITICAL_FREE_MB = 700L

        fun getSystemTelemetryMap(context: Context): WritableMap {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            am.getMemoryInfo(memInfo)

            val availMb = memInfo.availMem / (1024L * 1024L)
            val totalMb = memInfo.totalMem / (1024L * 1024L)

            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            val thermalStatus = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                pm.currentThermalStatus
            } else {
                0
            }

            val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
            val batteryPct = if (level >= 0 && scale > 0) (level * 100) / scale else 100
            val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL

            val map = Arguments.createMap()
            map.putDouble("availMemMb", availMb.toDouble())
            map.putDouble("totalMemMb", totalMb.toDouble())
            map.putBoolean("lowMemory", memInfo.lowMemory || availMb < CRITICAL_FREE_MB)
            map.putInt("thermalStatus", thermalStatus)
            map.putInt("batteryPct", batteryPct)
            map.putBoolean("isCharging", isCharging)
            map.putBoolean("isMiui", VortexMiuiGuardian.isMiuiDevice())
            map.putBoolean("isShizukuReady", VortexShizukuBridge.isShizukuAvailable())
            map.putBoolean("isAccessibilityEnabled", VortexAccessibilityService.instance != null)
            map.putBoolean("canDrawOverlays", VortexMiuiGuardian.canDrawOverlays(context))
            return map
        }

        fun startMonitoring(reactContext: ReactApplicationContext) {
            if (monitorJob?.isActive == true) return
            monitorJob = scope.launch {
                while (isActive) {
                    try {
                        val telemetry = getSystemTelemetryMap(reactContext)
                        val availMb = telemetry.getDouble("availMemMb").toLong()
                        val thermal = telemetry.getInt("thermalStatus")
                        if (availMb < CRITICAL_FREE_MB || thermal >= 3) {
                            val payload = Arguments.createMap()
                            payload.putDouble("availMemMb", availMb.toDouble())
                            payload.putInt("thermalStatus", thermal)
                            payload.putString("action", "UNLOAD_HEAVY_MODELS")
                            if (reactContext.hasActiveReactInstance()) {
                                reactContext
                                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                    .emit("onMemoryPressure", payload)
                            }
                        }
                    } catch (_: Exception) {
                    }
                    delay(4000L)
                }
            }
        }

        fun stopMonitoring() {
            monitorJob?.cancel()
            monitorJob = null
        }
    }
}
