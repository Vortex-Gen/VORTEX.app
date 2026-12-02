package com.vortex.app

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise

class VortexBridgeModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VortexBridge"

    @ReactMethod
    fun getScreenHierarchy(promise: Promise) {
        val service = VortexAccessibilityService.instance
        if (service == null) {
            promise.reject("ACC_ERR", "Accessibility Service not bound")
            return
        }
        promise.resolve(service.dumpNodeTree())
    }

    @ReactMethod
    fun performClick(x: Float, y: Float, promise: Promise) {
        val service = VortexAccessibilityService.instance
        if (service == null) {
            promise.reject("ACC_ERR", "Accessibility Service not bound")
            return
        }
        service.clickAt(x, y) { success ->
            promise.resolve(success)
        }
    }

    @ReactMethod
    fun startFloatingService(promise: Promise) {
        try {
            val intent = android.content.Intent(reactContext, VortexFloatingService::class.java)
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent)
            } else {
                reactContext.startService(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SRV_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopFloatingService(promise: Promise) {
        try {
            val intent = android.content.Intent(reactContext, VortexFloatingService::class.java)
            reactContext.stopService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SRV_ERR", e.message, e)
        }
    }
}
