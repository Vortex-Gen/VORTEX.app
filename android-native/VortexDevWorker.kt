package com.vortex.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

class VortexDevWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        private const val CHANNEL_ID = "vortex_dev_studio_worker"
        private const val NOTIF_ID = 5041
    }

    override suspend fun doWork(): Result {
        val projectId = inputData.getString("projectId") ?: return Result.failure()
        val taskJson = inputData.getString("taskJson") ?: "[]"
        setForeground(createForegroundInfo(projectId, "Booting 6-Agent Queue...", 0))

        val tasks = try {
            JSONArray(taskJson)
        } catch (_: Exception) {
            JSONArray()
        }

        val total = tasks.length().coerceAtLeast(1)
        var i = 0
        while (i < tasks.length()) {
            if (isStopped) return Result.success()

            val telemetry = VortexMemoryArbiter.getSystemTelemetryMap(applicationContext)
            val availMb = telemetry.getDouble("availMemMb")
            val battery = telemetry.getInt("batteryPct")
            val charging = telemetry.getBoolean("isCharging")
            val thermal = telemetry.getInt("thermalStatus")

            if (availMb < 650.0 || (battery <= 15 && !charging) || thermal >= 3) {
                emitProgress(projectId, i, total, "PAUSED_GUARDIAN", "Waiting for RAM/Battery/Thermal recovery")
                delay(15000L)
                continue
            }

            val item = tasks.optJSONObject(i) ?: JSONObject()
            val taskId = item.optString("id", "task_$i")
            val title = item.optString("title", "Executing Step ${i + 1}")
            val pct = ((i + 1) * 100) / total

            setForeground(createForegroundInfo(projectId, title, pct))
            setProgress(workDataOf("projectId" to projectId, "step" to i + 1, "total" to total, "taskId" to taskId))
            emitProgress(projectId, i + 1, total, "STEP_READY", taskId)
            delay(1200L)
            i++
        }

        emitProgress(projectId, total, total, "QUEUE_COMPLETED", "")
        return Result.success()
    }

    private fun createForegroundInfo(projectId: String, status: String, progressPct: Int): ForegroundInfo {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "VORTEX Autonomous Dev Studio",
                NotificationManager.IMPORTANCE_LOW
            )
            applicationContext.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
        val cancelIntent = WorkManager.getInstance(applicationContext).createCancelPendingIntent(id)
        val notif = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setContentTitle("VORTEX Dev Studio [$projectId]")
            .setContentText(status)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setProgress(100, progressPct, false)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", cancelIntent)
            .build()
        return if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            ForegroundInfo(
                NOTIF_ID,
                notif,
                android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            ForegroundInfo(NOTIF_ID, notif)
        }
    }

    private fun emitProgress(projectId: String, step: Int, total: Int, state: String, taskId: String) {
        try {
            val reactApp = applicationContext as? ReactApplication ?: return
            val ctx = reactApp.reactNativeHost.reactInstanceManager.currentReactContext ?: return
            if (ctx.hasActiveReactInstance()) {
                val map = Arguments.createMap()
                map.putString("projectId", projectId)
                map.putInt("step", step)
                map.putInt("total", total)
                map.putString("state", state)
                map.putString("taskId", taskId)
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("onDevWorkerProgress", map)
            }
        } catch (_: Exception) {
        }
    }
}
