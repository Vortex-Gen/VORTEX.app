package com.vortex.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class VortexAlarmMacroReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val macroName = intent.getStringExtra("macroName") ?: "Unnamed"
        val launchIntent = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra("triggeredMacro", macroName)
        }
        context.startActivity(launchIntent)
    }
}
