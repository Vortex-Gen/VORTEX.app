package com.vortex.app

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.telephony.SmsManager
import android.util.Base64
import androidx.core.content.FileProvider
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.io.File
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class VortexBridgeModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val bridgeScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun getName(): String = "VortexBridge"

    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}

    @ReactMethod
    fun getSystemTelemetry(promise: Promise) {
        try {
            VortexMemoryArbiter.startMonitoring(reactContext)
            promise.resolve(VortexMemoryArbiter.getSystemTelemetryMap(reactContext))
        } catch (e: Exception) {
            promise.reject("TELEMETRY_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun getDeviceMemoryStats(promise: Promise) {
        getSystemTelemetry(promise)
    }

    @ReactMethod
    fun wakeAndUnlockDevice(promise: Promise) {
        VortexAccessibilityService.instance?.wakeAndUnlockDevice()
        promise.resolve(true)
    }

    @ReactMethod
    fun setScreenUnlockEnabled(enabled: Boolean, promise: Promise) {
        promise.resolve(true)
    }

    @ReactMethod
    fun setAutoUnlockEnabled(enabled: Boolean, promise: Promise) {
        promise.resolve(true)
    }

    @ReactMethod
    fun setKeepAwakeMode(enabled: Boolean, promise: Promise) {
        val intent = Intent(reactContext, VortexFloatingService::class.java).apply {
            action = "com.vortex.app.ACTION_KEEP_AWAKE"
            putExtra("enabled", enabled)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            reactContext.startForegroundService(intent)
        } else {
            reactContext.startService(intent)
        }
        promise.resolve(true)
    }

    @ReactMethod
    fun showFloatingHudCard(text: String, promise: Promise) {
        VortexAccessibilityService.instance?.showFloatingHudCard(text)
        promise.resolve(true)
    }

    @ReactMethod
    fun setUserWorkflowRecording(enabled: Boolean, promise: Promise) {
        VortexAccessibilityService.instance?.setUserWorkflowRecording(enabled)
        promise.resolve(true)
    }

    @ReactMethod
    fun captureScreenAndDom(promise: Promise) {
        try {
            val svc = VortexAccessibilityService.instance
            if (svc != null) {
                promise.resolve(svc.captureHierarchyJson())
            } else {
                promise.resolve("{\"nodes\":[]}")
            }
        } catch (e: Exception) {
            promise.reject("CAPTURE_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun tapAtCoordinates(x: Double, y: Double, promise: Promise) {
        try {
            val svc = VortexAccessibilityService.instance
            val res = svc?.findAndTapByAnchorOrCoords("", "", x.toFloat(), y.toFloat()) ?: false
            promise.resolve(res)
        } catch (e: Exception) {
            promise.reject("TAP_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun tapByTag(tag: String, promise: Promise) {
        try {
            val svc = VortexAccessibilityService.instance
            val res = svc?.findAndTapByAnchorOrCoords(tag, tag, 0.5f, 0.5f, false) ?: false
            promise.resolve(res)
        } catch (e: Exception) {
            promise.reject("TAP_TAG_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun injectText(text: String, promise: Promise) {
        try {
            val svc = VortexAccessibilityService.instance
            val res = svc?.injectTextIntoFocusedNode(text) ?: false
            promise.resolve(res)
        } catch (e: Exception) {
            promise.reject("INJECT_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun toggleTorch(enabled: Boolean, promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val cameraManager = reactContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
                val cameraId = cameraManager?.cameraIdList?.firstOrNull()
                if (cameraId != null) {
                    cameraManager.setTorchMode(cameraId, enabled)
                    promise.resolve(true)
                    return
                }
            }
            promise.resolve(false)
        } catch (e: Exception) {
            promise.reject("TORCH_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun runTurboSweep(promise: Promise) {
        try {
            val activityManager = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val beforeInfo = ActivityManager.MemoryInfo()
            activityManager?.getMemoryInfo(beforeInfo)

            reactContext.cacheDir?.listFiles()?.forEach { file ->
                if (file.isFile && (file.name.startsWith("el_") || file.name.startsWith("offline_") || file.name.startsWith("vortex_tmp_"))) {
                    file.delete()
                }
            }
            System.runFinalization()
            Runtime.getRuntime().gc()

            val afterInfo = ActivityManager.MemoryInfo()
            activityManager?.getMemoryInfo(afterInfo)
            val freeMb = afterInfo.availMem / (1024 * 1024)
            val totalMb = afterInfo.totalMem / (1024 * 1024)
            val freedMb = ((afterInfo.availMem - beforeInfo.availMem) / (1024 * 1024)).coerceAtLeast(0L)
            val result = Arguments.createMap().apply {
                putDouble("freedMb", freedMb.toDouble())
                putDouble("freeRamMb", freeMb.toDouble())
                putDouble("totalRamMb", totalMb.toDouble())
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("SWEEP_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun scheduleMacroAlarm(macroId: String, hour: Int, minute: Int, daysMask: Int, payloadJson: String, promise: Promise) {
        try {
            val alarmManager = reactContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            val intent = Intent(reactContext, VortexAlarmMacroReceiver::class.java).apply {
                putExtra("macroId", macroId)
                putExtra("macroName", macroId)
                putExtra("payload", payloadJson)
                putExtra("hour", hour)
                putExtra("minute", minute)
                putExtra("daysMask", daysMask)
            }
            val pendingIntent = PendingIntent.getBroadcast(
                reactContext,
                macroId.hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val calendar = java.util.Calendar.getInstance().apply {
                set(java.util.Calendar.HOUR_OF_DAY, hour)
                set(java.util.Calendar.MINUTE, minute)
                set(java.util.Calendar.SECOND, 0)
                set(java.util.Calendar.MILLISECOND, 0)
                if (timeInMillis <= System.currentTimeMillis()) {
                    add(java.util.Calendar.DAY_OF_YEAR, 1)
                }
                if (daysMask > 0) {
                    for (step in 0 until 7) {
                        val dayBit = 1 shl (get(java.util.Calendar.DAY_OF_WEEK) - 1)
                        if ((daysMask and dayBit) != 0) break
                        add(java.util.Calendar.DAY_OF_YEAR, 1)
                    }
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && alarmManager?.canScheduleExactAlarms() == false) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, calendar.timeInMillis, pendingIntent)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager?.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, calendar.timeInMillis, pendingIntent)
            } else {
                alarmManager?.setExact(AlarmManager.RTC_WAKEUP, calendar.timeInMillis, pendingIntent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ALARM_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun sendDirectReply(notificationKey: String, replyText: String, promise: Promise) {
        try {
            val success = VortexNotificationListener.sendDirectReply(notificationKey, replyText)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("REPLY_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun openSystemSettingsScreen(type: String, promise: Promise) {
        when (type) {
            "miui_autostart" -> VortexMiuiGuardian.openAutostartSettings(reactContext)
            "notifications" -> {
                val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(intent)
            }
            "app_info" -> {
                val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", reactContext.packageName, null)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(intent)
            }
            else -> {
                val intent = Intent(Settings.ACTION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(intent)
            }
        }
        promise.resolve(true)
    }

    @ReactMethod
    fun openDeviceSettingsCategory(category: String, promise: Promise) {
        val action = when (category.lowercase()) {
            "wifi" -> Settings.ACTION_WIFI_SETTINGS
            "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
            "display" -> Settings.ACTION_DISPLAY_SETTINGS
            "sound" -> Settings.ACTION_SOUND_SETTINGS
            "location" -> Settings.ACTION_LOCATION_SOURCE_SETTINGS
            "battery" -> Settings.ACTION_BATTERY_SAVER_SETTINGS
            else -> Settings.ACTION_SETTINGS
        }
        val intent = Intent(action).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        reactContext.startActivity(intent)
        promise.resolve(true)
    }

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun makeDirectCall(phoneNumber: String, promise: Promise) {
        try {
            val intent = Intent(Intent.ACTION_CALL).apply {
                data = Uri.parse("tel:$phoneNumber")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CALL_ERR", e.message)
        }
    }

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun sendDirectSms(phoneNumber: String, message: String, promise: Promise) {
        try {
            val smsManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                reactContext.getSystemService(SmsManager::class.java)
            } else {
                @Suppress("DEPRECATION")
                SmsManager.getDefault()
            }
            smsManager.sendTextMessage(phoneNumber, null, message, null, null)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SMS_ERR", e.message)
        }
    }

    @ReactMethod
    fun saveSecureVaultItem(key: String, value: String, promise: Promise) {
        try {
            val masterKeyAlias = androidx.security.crypto.MasterKeys.getOrCreate(androidx.security.crypto.MasterKeys.AES256_GCM_SPEC)
            val sharedPrefs = androidx.security.crypto.EncryptedSharedPreferences.create(
                "vortex_secure_vault",
                masterKeyAlias,
                reactContext,
                androidx.security.crypto.EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                androidx.security.crypto.EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
            sharedPrefs.edit().putString(key, value).apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("VAULT_SAVE_ERR", e.message)
        }
    }

    @ReactMethod
    fun getSecureVaultItem(key: String, promise: Promise) {
        try {
            val masterKeyAlias = androidx.security.crypto.MasterKeys.getOrCreate(androidx.security.crypto.MasterKeys.AES256_GCM_SPEC)
            val sharedPrefs = androidx.security.crypto.EncryptedSharedPreferences.create(
                "vortex_secure_vault",
                masterKeyAlias,
                reactContext,
                androidx.security.crypto.EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                androidx.security.crypto.EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
            promise.resolve(sharedPrefs.getString(key, null))
        } catch (e: Exception) {
            promise.reject("VAULT_GET_ERR", e.message)
        }
    }

    @ReactMethod
    fun requestAllFilesAccess(promise: Promise) {
        try {
            if (VortexMiuiGuardian.hasAllFilesAccess()) {
                promise.resolve(true)
            } else {
                VortexMiuiGuardian.openAllFilesAccessSettings(reactContext)
                promise.resolve(false)
            }
        } catch (e: Exception) {
            promise.reject("STORAGE_PERM_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun startVoiceEngine(config: ReadableMap, promise: Promise) {
        try {
            val wakewordDir = if (config.hasKey("wakewordDir")) config.getString("wakewordDir") ?: "" else ""
            val sttDir = if (config.hasKey("sttDir")) config.getString("sttDir") ?: "" else ""
            VortexVoiceEngine.startZeroBeepLoop(reactContext, wakewordDir, sttDir)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("VOICE_START_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopVoiceEngine(promise: Promise) {
        try {
            VortexVoiceEngine.stopZeroBeepLoop()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("VOICE_STOP_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun triggerCommandCapture(promise: Promise) {
        try {
            VortexVoiceEngine.enterCommandCapture(reactContext)
            promise.resolve(true)
        }

    @ReactMethod
    fun setLiveStreamingMode(enabled: Boolean, promise: Promise) {
        try {
            VortexVoiceEngine.setLivePcmStreaming(reactContext, enabled)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("LIVE_STREAM_ERR", e.message, e)
        }
    } catch (e: Exception) {
            promise.reject("VOICE_CAPTURE_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun speakOfflineTts(text: String, outputPath: String, promise: Promise) {
        bridgeScope.launch {
            try {
                val path = VortexVoiceEngine.synthesizeWavOffline(reactContext, text, outputPath)
                promise.resolve(path)
            } catch (e: Exception) {
                promise.reject("TTS_OFFLINE_ERR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun startFloatingOrb(stealthMode: Boolean, promise: Promise) {
        try {
            if (!VortexMiuiGuardian.canDrawOverlays(reactContext)) {
                VortexMiuiGuardian.openOverlaySettings(reactContext)
                promise.resolve(false)
                return
            }
            val intent = Intent(reactContext, VortexFloatingService::class.java)
            intent.action = "ACTION_START_ORB"
            intent.putExtra("stealthMode", stealthMode)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent)
            } else {
                reactContext.startService(intent)
            }
            VortexMiuiGuardian.scheduleServiceKeepAlive(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ORB_START_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopFloatingOrb(promise: Promise) {
        try {
            val intent = Intent(reactContext, VortexFloatingService::class.java)
            reactContext.stopService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ORB_STOP_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun updateAssistantOverlay(streamingText: String, state: String, promise: Promise) {
        try {
            VortexFloatingService.updateSheetContent(streamingText, state)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OVERLAY_UPDATE_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun hideAssistantOverlay(promise: Promise) {
        try {
            VortexFloatingService.collapseToOrb()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OVERLAY_HIDE_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun openMiuiAutostartSettings(promise: Promise) {
        VortexMiuiGuardian.openAutostartSettings(reactContext)
        promise.resolve(true)
    }

    @ReactMethod
    fun openBatteryUnrestrictedSettings(promise: Promise) {
        VortexMiuiGuardian.openBatteryUnrestrictedSettings(reactContext)
        promise.resolve(true)
    }

    @ReactMethod
    fun openOverlaySettings(promise: Promise) {
        VortexMiuiGuardian.openOverlaySettings(reactContext)
        promise.resolve(true)
    }

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        VortexMiuiGuardian.openAccessibilitySettings(reactContext)
        promise.resolve(true)
    }

    @ReactMethod
    fun executeShizukuCommand(command: String, promise: Promise) {
        bridgeScope.launch {
            try {
                val output = VortexShizukuBridge.runPrivilegedCommand(command)
                promise.resolve(output)
            } catch (e: Exception) {
                promise.reject("SHIZUKU_ERR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun dumpScreenTree(promise: Promise) {
        try {
            val svc = VortexAccessibilityService.instance
            if (svc == null) {
                promise.resolve("{\"error\":\"ACCESSIBILITY_DISABLED\"}")
            } else {
                promise.resolve(svc.captureHierarchyJson())
            }
        } catch (e: Exception) {
            promise.reject("DUMP_TREE_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun performAccessibilityAction(actionJson: String, promise: Promise) {
        try {
            val svc = VortexAccessibilityService.instance
            if (svc == null) {
                promise.resolve(false)
            } else {
                promise.resolve(svc.executeActionJson(actionJson))
            }
        } catch (e: Exception) {
            promise.reject("A11Y_ACT_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun enqueueDevWorker(projectId: String, taskJson: String, promise: Promise) {
        try {
            val data = Data.Builder()
                .putString("projectId", projectId)
                .putString("taskJson", taskJson)
                .build()
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<VortexDevWorker>()
                .setInputData(data)
                .setConstraints(constraints)
                .addTag("vortex_dev_$projectId")
                .build()
            WorkManager.getInstance(reactContext).enqueueUniqueWork(
                "vortex_dev_queue_$projectId",
                ExistingWorkPolicy.REPLACE,
                request
            )
            promise.resolve(request.id.toString())
        } catch (e: Exception) {
            promise.reject("WORKER_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun cancelDevWorker(projectId: String, promise: Promise) {
        try {
            WorkManager.getInstance(reactContext).cancelUniqueWork("vortex_dev_queue_$projectId")
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("WORKER_CANCEL_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun encryptAesGcm(plainText: String, passphrase: String, promise: Promise) {
        try {
            val keyBytes = MessageDigest.getInstance("SHA-256").digest(passphrase.toByteArray(Charsets.UTF_8))
            val keySpec = SecretKeySpec(keyBytes, "AES")
            val iv = ByteArray(12)
            SecureRandom().nextBytes(iv)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, keySpec, GCMParameterSpec(128, iv))
            val encrypted = cipher.doFinal(plainText.toByteArray(Charsets.UTF_8))
            val combined = ByteArray(iv.size + encrypted.size)
            System.arraycopy(iv, 0, combined, 0, iv.size)
            System.arraycopy(encrypted, 0, combined, iv.size, encrypted.size)
            promise.resolve(Base64.encodeToString(combined, Base64.NO_WRAP))
        } catch (e: Exception) {
            promise.reject("ENCRYPT_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun decryptAesGcm(cipherBase64: String, passphrase: String, promise: Promise) {
        try {
            val combined = Base64.decode(cipherBase64, Base64.NO_WRAP)
            val iv = combined.copyOfRange(0, 12)
            val encrypted = combined.copyOfRange(12, combined.size)
            val keyBytes = MessageDigest.getInstance("SHA-256").digest(passphrase.toByteArray(Charsets.UTF_8))
            val keySpec = SecretKeySpec(keyBytes, "AES")
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, keySpec, GCMParameterSpec(128, iv))
            val plain = cipher.doFinal(encrypted)
            promise.resolve(String(plain, Charsets.UTF_8))
        } catch (e: Exception) {
            promise.reject("DECRYPT_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun installApkUpdate(apkPath: String, promise: Promise) {
        try {
            val cleanPath = if (apkPath.startsWith("file://")) apkPath.removePrefix("file://") else apkPath
            val apkFile = File(cleanPath)
            if (!apkFile.exists()) {
                promise.reject("INSTALL_ERR", "APK file not found at path: $cleanPath")
                return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!reactContext.packageManager.canRequestPackageInstalls()) {
                    val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                        data = Uri.parse("package:${reactContext.packageName}")
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    reactContext.startActivity(intent)
                    promise.reject("INSTALL_PERMISSION", "Unknown app sources permission required. Settings opened.")
                    return
                }
            }

            val apkUri = FileProvider.getUriForFile(
                reactContext,
                "${reactContext.packageName}.fileprovider",
                apkFile
            )

            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("INSTALL_ERR", e.message, e)
        }
    }
}
