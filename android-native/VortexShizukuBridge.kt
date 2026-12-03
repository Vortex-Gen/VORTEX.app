package com.vortex.app

import android.content.pm.PackageManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import rikka.shizuku.Shizuku
import java.io.BufferedReader
import java.io.InputStreamReader

object VortexShizukuBridge {

    fun isShizukuAvailable(): Boolean {
        return try {
            Shizuku.pingBinder() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
        } catch (_: Throwable) {
            false
        }
    }

    suspend fun runPrivilegedCommand(command: String): String = withContext(Dispatchers.IO) {
        try {
            if (!Shizuku.pingBinder()) {
                return@withContext "ERROR:SHIZUKU_NOT_RUNNING"
            }
            if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
                Shizuku.requestPermission(9001)
                return@withContext "ERROR:SHIZUKU_PERMISSION_REQUESTED"
            }
            val newProcMethod = Shizuku::class.java.getDeclaredMethod(
                "newProcess",
                Array<String>::class.java,
                Array<String>::class.java,
                String::class.java
            )
            newProcMethod.isAccessible = true
            val process = newProcMethod.invoke(null, arrayOf("sh", "-c", command), null, null) as Process
            val stdout = BufferedReader(InputStreamReader(process.inputStream)).readText()
            val stderr = BufferedReader(InputStreamReader(process.errorStream)).readText()
            val exitCode = process.waitFor()
            if (exitCode == 0) stdout.trim().ifEmpty { "OK" } else "ERR($exitCode):${stderr.trim()}"
        } catch (t: Throwable) {
            "ERROR:${t.message ?: "SHIZUKU_EXEC_FAILED"}"
        }
    }
}
