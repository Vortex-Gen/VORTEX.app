package com.vortex.app

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.StatFs
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class VortexMemoryArbiter(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private val scheduler: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private val isMonitoring: AtomicBoolean = AtomicBoolean(false)
    private var lastBroadcastTimestamp: Long = 0L
    private val broadcastCooldownMs: Long = 10000L

    init {
        startBackgroundMonitoring()
    }

    override fun getName(): String {
        return "VortexMemoryArbiter"
    }

    private fun startBackgroundMonitoring() {
        if (!isMonitoring.compareAndSet(false, true)) {
            return
        }
        scheduler.scheduleAtFixedRate({
            try {
                if (!reactContext.hasActiveReactContext()) {
                    return@scheduleAtFixedRate
                }
                val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return@scheduleAtFixedRate
                val mi = ActivityManager.MemoryInfo()
                am.getMemoryInfo(mi)

                val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
                val thermalStatus = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm != null) {
                    pm.currentThermalStatus
                } else {
                    0
                }

                val availMb = mi.availMem / (1024 * 1024)
                val totalMb = mi.totalMem / (1024 * 1024)
                val usagePercentage = ((totalMb - availMb).toDouble() / totalMb.toDouble()) * 100.0
                val thresholdMb = 700L
                val currentTime = System.currentTimeMillis()

                if (availMb < thresholdMb || mi.lowMemory || thermalStatus >= PowerManager.THERMAL_STATUS_SEVERE) {
                    if (currentTime - lastBroadcastTimestamp > broadcastCooldownMs) {
                        lastBroadcastTimestamp = currentTime
                        val params = Arguments.createMap().apply {
                            putDouble("availMemMb", availMb.toDouble())
                            putDouble("totalMemMb", totalMb.toDouble())
                            putDouble("memoryUsagePercentage", usagePercentage)
                            putBoolean("lowMemory", mi.lowMemory)
                            putInt("thermalStatus", thermalStatus)
                            putDouble("thresholdMb", thresholdMb.toDouble())
                            putDouble("timestamp", currentTime.toDouble())
                        }
                        try {
                            reactContext
                                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                .emit("VortexMemoryPressure", params)
                        } catch (emitEx: Exception) {
                        }
                    }
                }
            } catch (e: Exception) {
            }
        }, 3, 3, TimeUnit.SECONDS)
    }

    @ReactMethod
    fun getSystemMemoryInfo(promise: Promise) {
        try {
            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            if (am == null) {
                promise.reject("MEM_ERR", "ActivityManager not available")
                return
            }
            val mi = ActivityManager.MemoryInfo()
            am.getMemoryInfo(mi)

            val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            val thermal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm != null) {
                pm.currentThermalStatus
            } else {
                0
            }

            val availMb = mi.availMem / (1024 * 1024)
            val totalMb = mi.totalMem / (1024 * 1024)
            val usagePercentage = ((totalMb - availMb).toDouble() / totalMb.toDouble()) * 100.0

            val map = Arguments.createMap().apply {
                putDouble("availMemMb", availMb.toDouble())
                putDouble("totalMemMb", totalMb.toDouble())
                putDouble("memoryUsagePercentage", usagePercentage)
                putBoolean("lowMemory", mi.lowMemory)
                putInt("thermalStatus", thermal)
                putBoolean("isBelowPressureThreshold", availMb < 700L)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("MEM_ERR", e.message ?: "Unknown memory error", e)
        }
    }

    @ReactMethod
    fun checkStoragePath(promise: Promise) {
        try {
            val ext = Environment.getExternalStorageDirectory()
            val vortexDir = File(ext, "Vortex")
            var pathResolved = false
            if (!vortexDir.exists()) {
                try {
                    vortexDir.mkdirs()
                } catch (mkEx: Exception) {
                }
            }
            if (vortexDir.exists() && vortexDir.canWrite()) {
                try {
                    val stat = StatFs(vortexDir.absolutePath)
                    val availableBytes = stat.availableBlocksLong * stat.blockSizeLong
                    if (availableBytes > 100 * 1024 * 1024L) {
                        pathResolved = true
                        promise.resolve(vortexDir.absolutePath)
                        return
                    }
                } catch (statEx: Exception) {
                }
            }
            if (!pathResolved) {
                val fallbackDir = File(reactContext.filesDir, "Vortex")
                if (!fallbackDir.exists()) {
                    fallbackDir.mkdirs()
                }
                promise.resolve(fallbackDir.absolutePath)
            }
        } catch (e: Exception) {
            try {
                val fallbackDir = File(reactContext.filesDir, "Vortex")
                if (!fallbackDir.exists()) {
                    fallbackDir.mkdirs()
                }
                promise.resolve(fallbackDir.absolutePath)
            } catch (ex: Exception) {
                promise.reject("STORAGE_ERR", ex.message ?: "Failed to resolve storage path", ex)
            }
        }
    }

    @ReactMethod
    fun forceGarbageCollection(promise: Promise) {
        try {
            System.runFinalization()
            System.gc()
            Runtime.getRuntime().gc()
            System.runFinalization()
            System.gc()

            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am?.getMemoryInfo(mi)
            val availMb = if (mi != null && mi.availMem > 0) mi.availMem / (1024 * 1024) else 0L
            promise.resolve(availMb.toDouble())
        } catch (e: Exception) {
            promise.reject("GC_ERR", e.message ?: "Failed to execute GC", e)
        }
    }

    @ReactMethod
    fun registerHeavyModelExecution(modelName: String, promise: Promise) {
        try {
            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am?.getMemoryInfo(mi)
            val availMb = if (mi != null) mi.availMem / (1024 * 1024) else 0L
            if (availMb < 750L) {
                System.runFinalization()
                System.gc()
            }
            val map = Arguments.createMap().apply {
                putString("model", modelName)
                putBoolean("allowed", availMb >= 500L)
                putDouble("currentAvailMb", availMb.toDouble())
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("ARB_ERR", e.message ?: "Failed to evaluate heavy model constraints", e)
        }
    }

    @ReactMethod
    fun unregisterHeavyModelExecution(modelName: String, promise: Promise) {
        try {
            System.runFinalization()
            System.gc()
            Runtime.getRuntime().gc()
            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am?.getMemoryInfo(mi)
            val availMb = if (mi != null && mi.availMem > 0) mi.availMem / (1024 * 1024) else 0L
            promise.resolve(availMb.toDouble())
        } catch (e: Exception) {
            promise.reject("ARB_ERR", e.message ?: "Failed to unregister heavy model", e)
        }
    }

    override fun onCatalystInstanceDestroy() {
        super.onCatalystInstanceDestroy()
        try {
            isMonitoring.set(false)
            scheduler.shutdownNow()
        } catch (e: Exception) {
        }
    }
}
