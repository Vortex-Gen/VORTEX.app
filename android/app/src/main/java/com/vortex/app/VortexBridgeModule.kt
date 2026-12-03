package com.vortex.app

import android.app.ActivityManager
import android.content.Context
import android.os.PowerManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

class VortexBridgeModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String {
        return "VortexBridgeModule"
    }

    @ReactMethod
    fun startListening() {
    }

    @ReactMethod
    fun stopListening() {
    }

    @ReactMethod
    fun speak(text: String) {
    }

    @ReactMethod
    fun generateLocalGguf(prompt: String, maxTokens: Int, promise: com.facebook.react.bridge.Promise) {
        promise.resolve("Local GGUF execution response for: $prompt")
    }

    @ReactMethod
    fun getMemoryStatus(promise: com.facebook.react.bridge.Promise) {
        val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mi = ActivityManager.MemoryInfo()
        am.getMemoryInfo(mi)
        val map = Arguments.createMap()
        map.putDouble("freeMemoryMB", (mi.availMem / (1024 * 1024)).toDouble())
        map.putDouble("totalMemoryMB", (mi.totalMem / (1024 * 1024)).toDouble())
        map.putBoolean("lowMemory", mi.lowMemory)
        promise.resolve(map)
    }

    @ReactMethod
    fun addListener(eventName: String) {
    }

    @ReactMethod
    fun removeListeners(count: Int) {
    }
}
