package com.vortex.app

import android.app.Notification
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class VortexNotificationListener : NotificationListenerService() {

    companion object {
        private const val TAG = "VortexNotificationListener"
        private const val EVENT_NAME = "VORTEX_NOTIFICATION_EVENT"
        private const val CLIPBOARD_WATCH_ACTION = "com.vortex.app.CLIPBOARD_WATCH"
        private const val MAX_OFFLINE_QUEUE_SIZE = 150
        private const val STORAGE_QUOTA_BYTES = 5 * 1024 * 1024L
        var reactContext: ReactApplicationContext? = null

        @JvmStatic
        fun sendDirectReply(notificationKey: String, replyText: String): Boolean {
            try {
                val service = activeInstance ?: return false
                val sbn = service.getActiveNotifications().find { it.key == notificationKey } ?: return false
                val actions = sbn.notification.actions ?: return false
                for (action in actions) {
                    if (action != null && action.remoteInputs != null) {
                        for (remoteInput in action.remoteInputs) {
                            val intent = Intent().apply {
                                val bundle = Bundle().apply {
                                    putString(remoteInput.resultKey, replyText)
                                }
                                RemoteInput.addResultsToIntent(action.remoteInputs, this, bundle)
                            }
                            action.actionIntent.send(service, 0, intent)
                            return true
                        }
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to send direct reply", e)
            }
            return false
        }

        @Volatile private var activeInstance: VortexNotificationListener? = null
    }

    private val executor: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private val isRunning = AtomicBoolean(true)
    private val memoryPressureFlag = AtomicBoolean(false)

    override fun onCreate() {
        super.onCreate()
        activeInstance = this
        try {
            val dbDir = File(filesDir, "vortex_notifications")
            if (!dbDir.exists()) {
                dbDir.mkdirs()
            }
            val queueDir = File(filesDir, "vortex_notification_queue")
            if (!queueDir.exists()) {
                queueDir.mkdirs()
            }
            startPeriodicQueueFlush()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to initialize notification directories", e)
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (!isRunning.get() || sbn == null) return
        
        try {
            val packageName = sbn.packageName ?: return
            val notification = sbn.notification ?: return
            val extras = notification.extras ?: return
            
            val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
            val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
            val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString() ?: ""
            val postTime = sbn.postTime
            val notificationKey = sbn.key
            val category = notification.category ?: ""
            val channelId = notification.channelId ?: ""

            var canReply = false
            try {
                if (notification.actions != null) {
                    for (action in notification.actions) {
                        if (action?.remoteInputs != null && action.remoteInputs.isNotEmpty()) {
                            canReply = true
                            break
                        }
                    }
                }
            } catch (_: Exception) {
            }

            if (title.isEmpty() && text.isEmpty()) return

            val otpRegex = Regex("(?i)(?:otp|code|pin|verification|password)[^0-9]{0,20}(\\d{4,8})|(\\d{4,8})[^0-9]{0,20}(?:otp|code|verification)")
            val otpMatch = otpRegex.find("$title $text")
            val extractedOtp = otpMatch?.groups?.get(1)?.value ?: otpMatch?.groups?.get(2)?.value ?: ""

            executor.submit {
                try {
                    val payloadMap = Arguments.createMap().apply {
                        putString("key", notificationKey)
                        putString("packageName", packageName)
                        putString("title", title)
                        putString("body", text)
                        putString("otp", extractedOtp)
                        putBoolean("canDirectReply", canReply)
                        putDouble("timestamp", postTime.toDouble())
                    }

                    if (isMemoryConstrained()) {
                        persistToDiskQueue(notificationKey, payloadMap)
                    } else {
                        persistAndEmitNotification(
                            key = notificationKey,
                            pkg = packageName,
                            title = title,
                            text = text,
                            subText = subText,
                            category = category,
                            channelId = channelId,
                            canReply = canReply,
                            time = postTime,
                            payload = payloadMap
                        )
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Error processing posted notification in worker", e)
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Exception in onNotificationPosted wrapper", e)
        }
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (!isRunning.get() || sbn == null) return
        
        try {
            val notificationKey = sbn.key ?: return
            val removeReason = sbn.id
            
            executor.submit {
                try {
                    val payload = Arguments.createMap().apply {
                        putString("type", "removed")
                        putString("key", notificationKey)
                        putInt("removeReason", removeReason)
                        putDouble("timestamp", System.currentTimeMillis().toDouble())
                    }
                    
                    if (isMemoryConstrained()) {
                        persistToDiskQueue(notificationKey, payload)
                    } else {
                        emitToReactSafely(payload)
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Error emitting removed notification", e)
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Exception in onNotificationRemoved wrapper", e)
        }
    }

    private fun persistAndEmitNotification(
        key: String,
        pkg: String,
        title: String,
        text: String,
        subText: String,
        category: String,
        channelId: String,
        canReply: Boolean,
        time: Long,
        payload: WritableMap
    ) {
        try {
            val jsonObject = JSONObject().apply {
                put("key", key)
                put("packageName", pkg)
                put("title", title)
                put("text", text)
                put("subText", subText)
                put("category", category)
                put("channelId", channelId)
                put("canReply", canReply)
                put("postTime", time)
                put("timestamp", System.currentTimeMillis())
            }

            val targetDir = File(filesDir, "vortex_notifications")
            if (!targetDir.exists()) {
                targetDir.mkdirs()
            }

            val file = File(targetDir, "latest_notification.json")
            if (file.length() > STORAGE_QUOTA_BYTES) {
                file.delete()
            }
            
            file.writeText(jsonObject.toString(), StandardCharsets.UTF_8)

            val historyFile = File(targetDir, "history_${System.currentTimeMillis()}.json")
            historyFile.writeText(jsonObject.toString(), StandardCharsets.UTF_8)
            trimHistoryDirectory(targetDir)

            emitToReactSafely(payload)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to persist and emit notification securely", e)
            persistToDiskQueue(key, payload)
        }
    }

    private fun emitToReactSafely(payload: WritableMap) {
        try {
            val context = reactContext ?: (application as? ReactApplication)?.reactNativeHost?.reactInstanceManager?.currentReactContext
            if (context != null && context.hasActiveCatalystInstance()) {
                context
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(EVENT_NAME, payload)
            } else {
                val uniqueKey = payload.getString("key") ?: "fallback_${System.currentTimeMillis()}"
                persistToDiskQueue(uniqueKey, payload)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to emit notification event to React Native bridge", e)
            val uniqueKey = payload.getString("key") ?: "fallback_${System.currentTimeMillis()}"
            persistToDiskQueue(uniqueKey, payload)
        }
    }

    private fun persistToDiskQueue(key: String, payload: WritableMap) {
        try {
            val queueDir = File(filesDir, "vortex_notification_queue")
            if (!queueDir.exists()) {
                queueDir.mkdirs()
            }

            val sanitizedKey = key.replace(Regex("[^a-zA-Z0-9_-]"), "_")
            val queueFile = File(queueDir, "queue_${System.currentTimeMillis()}_$sanitizedKey.json")

            val bodyText = payload.getString("body") ?: payload.getString("text") ?: ""
            val jsonObject = JSONObject().apply {
                put("type", payload.getString("type") ?: "unknown")
                put("key", payload.getString("key") ?: "")
                put("packageName", payload.getString("packageName") ?: "")
                put("title", payload.getString("title") ?: "")
                put("text", bodyText)
                put("subText", payload.getString("subText") ?: "")
                put("canReply", if (payload.hasKey("canDirectReply")) payload.getBoolean("canDirectReply") else false)
                put("otp", payload.getString("otp") ?: "")
                put("timestamp", System.currentTimeMillis())
            }

            queueFile.writeText(jsonObject.toString(), StandardCharsets.UTF_8)
            enforceQueueSizeLimit(queueDir)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to persist offline notification queue item", e)
        }
    }

    private fun startPeriodicQueueFlush() {
        try {
            executor.scheduleAtFixedRate({
                try {
                    val context = reactContext ?: (application as? ReactApplication)?.reactNativeHost?.reactInstanceManager?.currentReactContext
                    if (context != null && context.hasActiveCatalystInstance()) {
                        val queueDir = File(filesDir, "vortex_notification_queue")
                        if (queueDir.exists() && queueDir.isDirectory) {
                            val files = queueDir.listFiles()
                            if (files != null && files.isNotEmpty()) {
                                for (file in files) {
                                    try {
                                        val content = file.readText(StandardCharsets.UTF_8)
                                        val obj = JSONObject(content)
                                        val map = Arguments.createMap().apply {
                                            putString("key", obj.optString("key", ""))
                                            putString("packageName", obj.optString("packageName", ""))
                                            putString("title", obj.optString("title", ""))
                                            putString("body", obj.optString("text", ""))
                                            putString("otp", obj.optString("otp", ""))
                                            putBoolean("canDirectReply", obj.optBoolean("canReply", false))
                                            putDouble("timestamp", obj.optDouble("timestamp", System.currentTimeMillis().toDouble()))
                                        }
                                        context
                                            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                            .emit(EVENT_NAME, map)
                                        file.delete()
                                    } catch (ex: Exception) {
                                        Log.e(TAG, "Error flushing individual queued file", ex)
                                    }
                                }
                            }
                        }
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Error in periodic queue flush loop", e)
                }
            }, 10, 30, TimeUnit.SECONDS)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to schedule periodic queue flush", e)
        }
    }

    private fun enforceQueueSizeLimit(queueDir: File) {
        try {
            val files = queueDir.listFiles()
            if (files != null && files.size > MAX_OFFLINE_QUEUE_SIZE) {
                files.sortBy { it.lastModified() }
                val excessCount = files.size - MAX_OFFLINE_QUEUE_SIZE
                for (i in 0 until excessCount) {
                    files[i].delete()
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to enforce queue size limit", e)
        }
    }

    private fun trimHistoryDirectory(dir: File) {
        try {
            val files = dir.listFiles { _, name -> name.startsWith("history_") }
            if (files != null && files.size > 50) {
                files.sortBy { it.lastModified() }
                val excess = files.size - 50
                for (i in 0 until excess) {
                    files[i].delete()
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to trim notification history", e)
        }
    }

    private fun isMemoryConstrained(): Boolean {
        try {
            val runtime = Runtime.getRuntime()
            val usedMem = runtime.totalMemory() - runtime.freeMemory()
            val maxMem = runtime.maxMemory()
            val usageRatio = usedMem.toDouble() / maxMem.toDouble()
            val constrained = usageRatio > 0.85
            memoryPressureFlag.set(constrained)
            return constrained
        } catch (e: Exception) {
            Log.e(TAG, "Error checking memory constraints", e)
        }
        return false
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            if (intent != null && intent.action == CLIPBOARD_WATCH_ACTION) {
                val clipText = intent.getStringExtra("clipboard_content")
                if (!clipText.isNullOrEmpty()) {
                    val map = Arguments.createMap().apply {
                        putString("type", "clipboard")
                        putString("content", clipText)
                        putDouble("timestamp", System.currentTimeMillis().toDouble())
                    }
                    executor.submit {
                        emitToReactSafely(map)
                    }
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error handling start command in notification listener", e)
        }
        return START_STICKY
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        try {
            Log.i(TAG, "Notification listener successfully connected to system notification service.")
        } catch (e: Exception) {
            Log.e(TAG, "Error on listener connected", e)
        }
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        try {
            Log.w(TAG, "Notification listener disconnected from system notification service.")
        } catch (e: Exception) {
            Log.e(TAG, "Error on listener disconnected", e)
        }
    }

    override fun onDestroy() {
        try {
            isRunning.set(false)
            executor.shutdown()
            if (!executor.awaitTermination(2, TimeUnit.SECONDS)) {
                executor.shutdownNow()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error destroying notification listener", e)
        }
        activeInstance = null
        super.onDestroy()
    }
}
