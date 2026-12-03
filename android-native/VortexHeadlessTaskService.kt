package com.vortex.app

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class VortexHeadlessTaskService : HeadlessJsTaskService() {
        override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
        val extras = intent?.extras ?: return null
        val data = Arguments.fromBundle(extras)
        data.putString("macroId", extras.getString("macroId") ?: "")
        data.putString("macroName", extras.getString("macroName") ?: "")
        data.putString("payload", extras.getString("payload") ?: "{}")
        return HeadlessJsTaskConfig(
            "VortexMacroHeadlessTask",
            data,
            30000L,
            true
        )
    }
}
