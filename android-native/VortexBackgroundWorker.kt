package com.vortex.app

import android.content.Context
import android.content.Intent
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.facebook.react.bridge.Arguments

class VortexBackgroundWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val macroId = inputData.getString("macroId") ?: "periodic_health_check"
        val prompt = inputData.getString("prompt") ?: ""
        val intent = Intent(applicationContext, VortexHeadlessTaskService::class.java).apply {
            putExtra("macroId", macroId)
            putExtra("prompt", prompt)
        }
        return try {
            applicationContext.startService(intent)
            Result.success()
        } catch (e: Exception) {
            Result.retry()
        }
    }
}
