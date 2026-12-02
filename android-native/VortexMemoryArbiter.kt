package com.vortex.app

import android.app.ActivityManager
import android.os.Environment
import android.os.PowerManager
import android.content.Context
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File

class VortexMemoryArbiter(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VortexMemoryArbiter"

    @ReactMethod
    fun getSystemMemoryInfo(promise: Promise) {
        try {
            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am.getMemoryInfo(mi)
            val pm = reactContext.getSystemService(Context.POWER_SERVICE) as PowerManager
            val thermal = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                pm.currentThermalStatus
            } else {
                0
            }

            val map = com.facebook.react.bridge.Arguments.createMap().apply {
                putDouble("availMemMb", (mi.availMem / (1024 * 1024)).toDouble())
                putDouble("totalMemMb", (mi.totalMem / (1024 * 1024)).toDouble())
                putBoolean("lowMemory", mi.lowMemory)
                putInt("thermalStatus", thermal)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("MEM_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun checkStoragePath(promise: Promise) {
        val ext = Environment.getExternalStorageDirectory()
        val vortexDir = File(ext, "Vortex")
        if (!vortexDir.exists()) {
            vortexDir.mkdirs()
        }
        promise.resolve(vortexDir.absolutePath)
    }
}
