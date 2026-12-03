package com.vortex.app

import android.app.ActivityManager
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.Settings
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.facebook.react.bridge.*
import java.io.File
import java.util.concurrent.TimeUnit

class VortexBridgeModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private var torchEnabled = false
    private var isRecordingMacro = false
    private val recordedSteps = mutableListOf<String>()

    override fun getName(): String = "VortexBridge"

    @ReactMethod
    fun getSystemTelemetry(promise: Promise) {
        try {
            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            am.getMemoryInfo(memInfo)

            val stat = StatFs(Environment.getDataDirectory().path)
            val freeStorageMb = (stat.availableBlocksLong * stat.blockSizeLong) / (1024 * 1024)

            val batIntent = reactContext.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val level = batIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = batIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
            val temp = (batIntent?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0) / 10.0

            val map = Arguments.createMap().apply {
                putDouble("totalRamMb", (memInfo.totalMem / (1024 * 1024)).toDouble())
                putDouble("freeRamMb", (memInfo.availMem / (1024 * 1024)).toDouble())
                putBoolean("lowMemory", memInfo.lowMemory)
                putDouble("freeStorageMb", freeStorageMb.toDouble())
                putInt("batteryPct", if (scale > 0) (level * 100) / scale else 100)
                putDouble("batteryTempC", temp)
                putBoolean("accessibilityActive", VortexAccessibilityService.instance != null)
                putBoolean("overlayGranted", Settings.canDrawOverlays(reactContext))
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("TELEMETRY_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun runTurboSweep(promise: Promise) {
        try {
            reactContext.cacheDir?.deleteRecursively()
            reactContext.externalCacheDir?.deleteRecursively()
            System.gc()
            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val memBefore = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }.availMem / (1024 * 1024)
            Thread.sleep(250)
            val memAfter = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }.availMem / (1024 * 1024)
            val res = Arguments.createMap().apply {
                putDouble("freedMb", maxOf(0L, memAfter - memBefore).toDouble())
                putDouble("currentFreeRamMb", memAfter.toDouble())
            }
            promise.resolve(res)
        } catch (e: Exception) {
            promise.reject("SWEEP_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun toggleTorch(enable: Boolean, promise: Promise) {
        try {
            val cm = reactContext.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val cameraId = cm.cameraIdList.firstOrNull() ?: throw Exception("No camera flash")
            cm.setTorchMode(cameraId, enable)
            torchEnabled = enable
            promise.resolve(torchEnabled)
        } catch (e: Exception) {
            promise.reject("TORCH_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun captureScreenAndDom(promise: Promise) {
        val service = VortexAccessibilityService.instance
        if (service == null) {
            promise.reject("NO_ACCESSIBILITY", "Vortex Accessibility Service is not enabled")
            return
        }
        try {
            val domJson = service.dumpWindowHierarchyJson()
            promise.resolve(domJson)
        } catch (e: Exception) {
            promise.reject("DOM_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun tapCoordinates(x: Double, y: Double, promise: Promise) {
        val service = VortexAccessibilityService.instance
        if (service == null) {
            promise.reject("NO_ACCESSIBILITY", "Accessibility disabled")
            return
        }
        if (isRecordingMacro) recordedSteps.add("TAP:$x,$y")
        service.performBezierTap(x.toFloat(), y.toFloat())
        promise.resolve(true)
    }

    @ReactMethod
    fun tapByTag(tagOrText: String, promise: Promise) {
        val service = VortexAccessibilityService.instance
        if (service == null) {
            promise.reject("NO_ACCESSIBILITY", "Accessibility disabled")
            return
        }
        if (isRecordingMacro) recordedSteps.add("TAP_TEXT:$tagOrText")
        val ok = service.clickNodeByTextOrId(tagOrText)
        promise.resolve(ok)
    }

    @ReactMethod
    fun injectText(text: String, promise: Promise) {
        val service = VortexAccessibilityService.instance
        if (service == null) {
            promise.reject("NO_ACCESSIBILITY", "Accessibility disabled")
            return
        }
        if (isRecordingMacro) recordedSteps.add("TYPE:$text")
        val ok = service.injectTextIntoFocusedNode(text)
        promise.resolve(ok)
    }

    @ReactMethod
    fun performGlobalAction(actionId: Int, promise: Promise) {
        val service = VortexAccessibilityService.instance
        if (service == null) {
            promise.reject("NO_ACCESSIBILITY", "Accessibility disabled")
            return
        }
        promise.resolve(service.performGlobalAction(actionId))
    }

    @ReactMethod
    fun startMacroRecording(promise: Promise) {
        recordedSteps.clear()
        isRecordingMacro = true
        promise.resolve(true)
    }

    @ReactMethod
    fun stopMacroRecording(promise: Promise) {
        isRecordingMacro = false
        val arr = Arguments.createArray()
        recordedSteps.forEach { arr.pushString(it) }
        promise.resolve(arr)
    }

    @ReactMethod
    fun launchAppByName(query: String, promise: Promise) {
        try {
            val pm = reactContext.packageManager
            val packages = pm.getInstalledApplications(0)
            val match = packages.firstOrNull {
                val label = pm.getApplicationLabel(it).toString()
                label.equals(query, ignoreCase = true) ||
                    label.contains(query, ignoreCase = true) ||
                    it.packageName.contains(query, ignoreCase = true)
            }
            if (match != null) {
                val launchIntent = pm.getLaunchIntentForPackage(match.packageName)
                if (launchIntent != null) {
                    launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    reactContext.startActivity(launchIntent)
                    promise.resolve(match.packageName)
                    return
                }
            }
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("LAUNCH_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun scheduleMacroAlarm(macroId: String, triggerAtMillis: Double, prompt: String, promise: Promise) {
        try {
            val am = reactContext.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(reactContext, VortexAlarmMacroReceiver::class.java).apply {
                putExtra("macroId", macroId)
                putExtra("prompt", prompt)
            }
            val pending = PendingIntent.getBroadcast(
                reactContext,
                macroId.hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis.toLong(), pending)
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis.toLong(), pending)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ALARM_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun scheduleBackgroundWork(macroId: String, prompt: String, repeatMinutes: Int, promise: Promise) {
        try {
            val data = Data.Builder()
                .putString("macroId", macroId)
                .putString("prompt", prompt)
                .build()
            if (repeatMinutes >= 15) {
                val req = PeriodicWorkRequestBuilder<VortexBackgroundWorker>(repeatMinutes.toLong(), TimeUnit.MINUTES)
                    .setInputData(data)
                    .build()
                WorkManager.getInstance(reactContext).enqueueUniquePeriodicWork(
                    "vortex_$macroId",
                    ExistingPeriodicWorkPolicy.UPDATE,
                    req
                )
            } else {
                val req = OneTimeWorkRequestBuilder<VortexBackgroundWorker>()
                    .setInputData(data)
                    .build()
                WorkManager.getInstance(reactContext).enqueue(req)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("WORK_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun startFloatingOrb(promise: Promise) {
        try {
            if (!Settings.canDrawOverlays(reactContext)) {
                val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${reactContext.packageName}")).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(intent)
                promise.resolve(false)
                return
            }
            val svc = Intent(reactContext, VortexFloatingService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(svc)
            } else {
                reactContext.startService(svc)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ORB_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun scanLocalVortexAssets(promise: Promise) {
        try {
            val base = File(Environment.getExternalStorageDirectory(), "Vortex")
            val fontsDir = File(base, "assets/fonts")
            val modelDir = File(base, "model")

            val fontList = Arguments.createArray()
            if (fontsDir.exists() && fontsDir.isDirectory) {
                fontsDir.listFiles()?.filter {
                    it.extension.lowercase() in listOf("ttf", "otf")
                }?.forEach {
                    val item = Arguments.createMap().apply {
                        putString("name", it.nameWithoutExtension)
                        putString("path", "file://${it.absolutePath}")
                    }
                    fontList.pushMap(item)
                }
            }

            fun listFolder(sub: String): WritableArray {
                val arr = Arguments.createArray()
                val dir = File(modelDir, sub)
                if (dir.exists() && dir.isDirectory) {
                    dir.listFiles()?.forEach { arr.pushString(it.absolutePath) }
                }
                return arr
            }

            val ggufFile = modelDir.listFiles()?.firstOrNull { it.extension.lowercase() == "gguf" }
            val result = Arguments.createMap().apply {
                putBoolean("exists", base.exists())
                putArray("fonts", fontList)
                putString("ggufPath", ggufFile?.absolutePath ?: "")
                putDouble("ggufSizeMb", ((ggufFile?.length() ?: 0L) / (1024 * 1024)).toDouble())
                putArray("sttFiles", listFolder("stt"))
                putArray("ttsFiles", listFolder("tts"))
                putArray("wakewordFiles", listFolder("wakeword"))
                putArray("embeddingFiles", listFolder("embeddings"))
                putArray("visionFiles", listFolder("vision"))
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("SCAN_ERR", e.message, e)
        }
    }
}
