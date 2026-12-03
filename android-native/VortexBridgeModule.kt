package com.vortex.app

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.os.StatFs
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class VortexBridgeModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private val executor = Executors.newCachedThreadPool()
    private val isMacroRecordingActive = false
    private val macroEventsList = mutableListOf<WritableMap>()

    override fun getName(): String = "VortexBridge"

    private fun sendEvent(eventName: String, params: WritableMap?) {
        try {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(eventName, params)
        } catch (e: Exception) {
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
    }

    @ReactMethod
    fun removeListeners(count: Int) {
    }

    @ReactMethod
    fun getScreenHierarchy(promise: Promise) {
        try {
            val service = VortexAccessibilityService.instance
            if (service == null) {
                promise.reject("ACC_ERR", "Accessibility Service not bound")
                return
            }
            promise.resolve(service.dumpNodeTree())
        } catch (e: Exception) {
            promise.reject("ACC_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun performClick(x: Float, y: Float, promise: Promise) {
        try {
            val service = VortexAccessibilityService.instance
            if (service == null) {
                promise.reject("ACC_ERR", "Accessibility Service not bound")
                return
            }
            service.clickAt(x, y) { success ->
                promise.resolve(success)
            }
        } catch (e: Exception) {
            promise.reject("ACC_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun startFloatingService(promise: Promise) {
        try {
            val intent = Intent(reactContext, VortexFloatingService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent)
            } else {
                reactContext.startService(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SRV_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun stopFloatingService(promise: Promise) {
        try {
            val intent = Intent(reactContext, VortexFloatingService::class.java)
            reactContext.stopService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SRV_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun startFloatingOrb(promise: Promise) {
        startFloatingService(promise)
    }

    @ReactMethod
    fun stopFloatingOrb(promise: Promise) {
        stopFloatingService(promise)
    }

    @ReactMethod
    fun setOrbState(state: String, promise: Promise) {
        try {
            val intent = Intent(reactContext, VortexFloatingService::class.java).apply {
                putExtra("EXTRA_ORB_STATE", state)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent)
            } else {
                reactContext.startService(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ORB_STATE_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun startZeroBeepWakeword(promise: Promise) {
        try {
            val success = VortexVoiceEngine.getInstance(reactContext).startWakewordDetection { keyword ->
                val params = Arguments.createMap().apply {
                    putString("keyword", keyword)
                    putDouble("timestamp", System.currentTimeMillis().toDouble())
                }
                sendEvent("VortexWakewordTriggered", params)
            }
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("WAKEWORD_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun stopZeroBeepWakeword(promise: Promise) {
        try {
            VortexVoiceEngine.getInstance(reactContext).stopWakewordDetection()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("WAKEWORD_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun speakOfflineTts(text: String, promise: Promise) {
        try {
            VortexVoiceEngine.getInstance(reactContext).synthesizeSpeech(text) { success ->
                promise.resolve(success)
            }
        } catch (e: Exception) {
            promise.reject("TTS_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun runShizukuCommand(command: String, promise: Promise) {
        executor.execute {
            try {
                var outputStr = ""
                var errorStr = ""
                var exitCode = -1

                try {
                    val shizukuIntent = rikka.shizuku.Shizuku.newProcess(arrayOf("sh", "-c", command), null, null)
                    val reader = BufferedReader(InputStreamReader(shizukuIntent.inputStream))
                    val errReader = BufferedReader(InputStreamReader(shizukuIntent.errorStream))
                    val output = StringBuilder()
                    val error = StringBuilder()
                    var line: String? = reader.readLine()
                    while (line != null) {
                        output.append(line).append("\n")
                        line = reader.readLine()
                    }
                    var errLine: String? = errReader.readLine()
                    while (errLine != null) {
                        error.append(errLine).append("\n")
                        errLine = errReader.readLine()
                    }
                    shizukuIntent.waitFor()
                    exitCode = shizukuIntent.exitValue()
                    outputStr = output.toString().trim()
                    errorStr = error.toString().trim()
                } catch (shizukuEx: Exception) {
                    val process = Runtime.getRuntime().exec(arrayOf("sh", "-c", command))
                    val reader = BufferedReader(InputStreamReader(process.inputStream))
                    val errReader = BufferedReader(InputStreamReader(process.errorStream))
                    val output = StringBuilder()
                    val error = StringBuilder()
                    var line: String? = reader.readLine()
                    while (line != null) {
                        output.append(line).append("\n")
                        line = reader.readLine()
                    }
                    var errLine: String? = errReader.readLine()
                    while (errLine != null) {
                        error.append(errLine).append("\n")
                        errLine = errReader.readLine()
                    }
                    process.waitFor()
                    exitCode = process.exitValue()
                    outputStr = output.toString().trim()
                    errorStr = error.toString().trim()
                }

                val resultMap = Arguments.createMap().apply {
                    putInt("exitCode", exitCode)
                    putString("stdout", outputStr)
                    putString("stderr", errorStr)
                }
                promise.resolve(resultMap)
            } catch (e: Exception) {
                promise.reject("SHIZUKU_ERR", e.message ?: "Unknown error", e)
            }
        }
    }

    @ReactMethod
    fun startMacroRecording(promise: Promise) {
        try {
            macroEventsList.clear()
            val service = VortexAccessibilityService.instance
            if (service != null) {
                service.startMacroRecording { eventMap ->
                    macroEventsList.add(eventMap)
                    sendEvent("VortexMacroEventRecorded", eventMap)
                }
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("MACRO_REC_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun stopMacroRecording(promise: Promise) {
        try {
            val service = VortexAccessibilityService.instance
            service?.stopMacroRecording()
            
            val array = Arguments.createArray()
            for (ev in macroEventsList) {
                array.pushMap(ev)
            }
            promise.resolve(array)
        } catch (e: Exception) {
            promise.reject("MACRO_REC_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun playbackMacro(macroData: ReadableMap, promise: Promise) {
        executor.execute {
            try {
                val service = VortexAccessibilityService.instance
                if (service == null) {
                    promise.reject("MACRO_PB_ERR", "Accessibility Service not bound")
                    return@execute
                }
                val eventsArray = macroData.getArray("events")
                if (eventsArray != null) {
                    for (i in 0 until eventsArray.size()) {
                        val ev = eventsArray.getMap(i)
                        val type = ev.getString("type")
                        val x = ev.getDouble("x").toFloat()
                        val y = ev.getDouble("y").toFloat()
                        val delay = ev.getDouble("delay").toLong()
                        
                        if (delay > 0) {
                            Thread.sleep(delay)
                        }
                        if (type == "click") {
                            service.clickAt(x, y) {}
                        }
                    }
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("MACRO_PB_ERR", e.message ?: "Unknown error", e)
            }
        }
    }

    @ReactMethod
    fun checkShizukuPermission(promise: Promise) {
        try {
            var isAvailable = false
            var isGranted = false
            try {
                if (rikka.shizuku.Shizuku.pingBinder()) {
                    isAvailable = true
                    isGranted = rikka.shizuku.Shizuku.checkSelfPermission() == android.content.pm.PackageManager.PERMISSION_GRANTED
                }
            } catch (e: Exception) {
                isAvailable = false
            }
            val map = Arguments.createMap().apply {
                putBoolean("isAvailable", isAvailable)
                putBoolean("isGranted", isGranted)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("SHIZUKU_CHECK_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun requestShizukuPermission(promise: Promise) {
        try {
            if (rikka.shizuku.Shizuku.pingBinder()) {
                if (rikka.shizuku.Shizuku.checkSelfPermission() != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    rikka.shizuku.Shizuku.requestPermission(0)
                }
                promise.resolve(true)
            } else {
                promise.reject("SHIZUKU_ERR", "Shizuku binder not active")
            }
        } catch (e: Exception) {
            promise.reject("SHIZUKU_REQ_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun dispatchAccessibilityAction(actionType: String, data: WritableMap, promise: Promise) {
        try {
            val service = VortexAccessibilityService.instance
            if (service == null) {
                promise.reject("ACC_ERR", "Accessibility Service not bound")
                return
            }
            when (actionType) {
                "back" -> service.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK)
                "home" -> service.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME)
                "recents" -> service.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_RECENTS)
                "notifications" -> service.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS)
                "quick_settings" -> service.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS)
                else -> {}
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ACC_ACTION_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun captureScreenTree(promise: Promise) {
        getScreenHierarchy(promise)
    }

    @ReactMethod
    fun getDeviceMemoryStats(promise: Promise) {
        try {
            val activityManager = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            activityManager.getMemoryInfo(memInfo)

            val map = Arguments.createMap().apply {
                putDouble("totalMemory", memInfo.totalMem.toDouble())
                putDouble("availableMemory", memInfo.availMem.toDouble())
                putBoolean("isLowMemory", memInfo.lowMemory)
                putDouble("threshold", memInfo.threshold.toDouble())
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("MEM_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun trimDeviceMemory(level: Int, promise: Promise) {
        try {
            val params = Arguments.createMap().apply {
                putInt("level", level)
                putDouble("timestamp", System.currentTimeMillis().toDouble())
            }
            sendEvent("VortexMemoryPressure", params)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("MEM_TRIM_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun scheduleBackgroundWorker(workerName: String, promise: Promise) {
        try {
            val workRequest = OneTimeWorkRequestBuilder<VortexBackgroundWorker>().build()
            WorkManager.getInstance(reactContext).enqueue(workRequest)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("WORKER_ERR", e.message ?: "Unknown error", e)
        }
    }

    @ReactMethod
    fun checkStoragePath(path: String, promise: Promise) {
        try {
            val file = File(path)
            val exists = file.exists()
            val map = Arguments.createMap().apply {
                putBoolean("exists", exists)
                putBoolean("isDirectory", file.isDirectory)
                putDouble("freeSpace", if (exists) file.freeSpace.toDouble() else 0.0)
                putDouble("totalSpace", if (exists) file.totalSpace.toDouble() else 0.0)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("STORAGE_ERR", e.message ?: "Unknown error", e)
        }
    }
}
