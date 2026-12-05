package com.vortex.app

import android.content.Intent
import android.service.voice.VoiceInteractionService
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.app.ActivityManager
import android.content.Context
import android.os.PowerManager

class VortexVoiceInteractionService : VoiceInteractionService() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var isServiceInitialized = false

    override fun onReady() {
        super.onReady()
        try {
            val activityManager = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val memoryInfo = ActivityManager.MemoryInfo()
            activityManager?.getMemoryInfo(memoryInfo)
            
            if (memoryInfo.availMem < 400L * 1024L * 1024L) {
                Log.w("VortexVoiceService", "Low memory detected on ready, throttling init")
            }

            isServiceInitialized = true
            Log.i("VortexVoiceInteractionService", "Voice interaction service is ready and bound.")
        } catch (e: Exception) {
            Log.e("VortexVoiceInteractionService", "Error in onReady: ${e.message}")
            isServiceInitialized = false
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
            val isThermalThrottling = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                powerManager?.currentThermalStatus ?: 0 > PowerManager.THERMAL_STATUS_MODERATE
            } else {
                false
            }

            if (isThermalThrottling) {
                Log.w("VortexVoiceService", "Thermal throttling active, delaying voice command routing")
                mainHandler.postDelayed({ processCommand(intent) }, 2000L)
            } else {
                processCommand(intent)
            }
        } catch (e: Exception) {
            Log.e("VortexVoiceInteractionService", "Error in onStartCommand: ${e.message}")
        }
        return START_STICKY
    }

    private fun processCommand(intent: Intent?) {
        try {
            if (intent != null) {
                val action = intent.action
                if (action != null) {
                    Log.i("VortexVoiceInteractionService", "Received start command with action: $action")
                    routeToFloatingSession(action, intent)
                }
            }
        } catch (e: Exception) {
            Log.e("VortexVoiceService", "Failed to process command: ${e.message}")
        }
    }

    private fun routeToFloatingSession(action: String, sourceIntent: Intent) {
        try {
            val floatingIntent = Intent(this, VortexFloatingService::class.java).apply {
                this.action = "com.vortex.app.ACTION_ACTIVATE_ASSISTANT"
                putExtra("source_action", action)
                putExtra("timestamp", System.currentTimeMillis())
                putExtras(sourceIntent)
            }
            
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                startForegroundService(floatingIntent)
            } else {
                startService(floatingIntent)
            }
            emitSystemAssistEvent()
            Log.i("VortexVoiceService", "Successfully routed activation to VortexFloatingService")
        } catch (e: Exception) {
            Log.e("VortexVoiceService", "Exception routing to floating service: ${e.message}")
            fallbackLaunchSession()
        }
    }

    private fun fallbackLaunchSession() {
        try {
            mainHandler.post {
                try {
                    val fallbackIntent = Intent(this, VortexVoiceSessionService::class.java).apply {
                        this.action = "com.vortex.app.ACTION_FALLBACK_SESSION"
                    }
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                        startForegroundService(fallbackIntent)
                    } else {
                        startService(fallbackIntent)
                    }
                } catch (inner: Exception) {
                    Log.e("VortexVoiceService", "Fallback session launch failed: ${inner.message}")
                }
            }
        } catch (e: Exception) {
            Log.e("VortexVoiceService", "Critical fallback error: ${e.message}")
        }
    }

    override fun onDestroy() {
        try {
            isServiceInitialized = false
            super.onDestroy()
            Log.i("VortexVoiceInteractionService", "Voice interaction service destroyed.")
        } catch (e: Exception) {
            Log.e("VortexVoiceInteractionService", "Error in onDestroy: ${e.message}")
        }
    }

    private fun emitSystemAssistEvent() {
        try {
            val reactApp = application as? com.facebook.react.ReactApplication ?: return
            val ctx = reactApp.reactNativeHost.reactInstanceManager.currentReactContext ?: return
            if (ctx.hasActiveReactInstance()) {
                val treeJson = VortexAccessibilityService.instance?.captureHierarchyJson() ?: "{}"
                val parsed = org.json.JSONObject(treeJson)
                val map = com.facebook.react.bridge.Arguments.createMap().apply {
                    putString("packageName", parsed.optString("packageName", ""))
                    putString("nodesJson", parsed.optJSONArray("nodes")?.toString() ?: "[]")
                    putBoolean("autoListen", true)
                }
                ctx.getJSModule(com.facebook.react.modules.core.DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("VORTEX_SYSTEM_ASSIST_TRIGGERED", map)
            }
        } catch (_: Exception) {}
    }
}
