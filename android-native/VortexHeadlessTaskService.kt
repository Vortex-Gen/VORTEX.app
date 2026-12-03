package com.vortex.app

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class VortexHeadlessTaskService : HeadlessJsTaskService() {
    override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
        val extras = intent?.extras ?: return null
        val bundle = Arguments.fromBundle(extras).toBundle()
        bundle.putString("macroId", extras.getString("macroId"))
        bundle.putString("macroName", extras.getString("macroName"))
        bundle.putString("payload", extras.getString("payload"))
        return HeadlessJsTaskConfig(
            "VortexMacroHeadlessTask",
            bundle,
            30000L,
            true
        )
    }
}
