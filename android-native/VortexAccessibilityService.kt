package com.vortex.app

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONArray
import org.json.JSONObject

class VortexAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile var instance: VortexAccessibilityService? = null
        @Volatile var isRecordingMacro: Boolean = false
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (!isRecordingMacro || event == null) return
        val type = event.eventType
        if (type != AccessibilityEvent.TYPE_VIEW_CLICKED && type != AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED) {
            return
        }
        val source = event.source ?: return
        val rect = Rect()
        source.getBoundsInScreen(rect)
        val dm = resources.displayMetrics
        val normX = if (dm.widthPixels > 0) rect.centerX().toFloat() / dm.widthPixels else 0.5f
        val normY = if (dm.heightPixels > 0) rect.centerY().toFloat() / dm.heightPixels else 0.5f

        val stepObj = JSONObject().apply {
            put("action", if (type == AccessibilityEvent.TYPE_VIEW_CLICKED) "TAP" else "TYPE")
            put("packageName", event.packageName?.toString() ?: "")
            put("viewId", source.viewIdResourceName ?: "")
            put("textAnchor", source.text?.toString() ?: "")
            put("contentDescription", source.contentDescription?.toString() ?: "")
            put("normX", normX.toDouble())
            put("normY", normY.toDouble())
            put("typedText", if (type == AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED) event.text?.joinToString("") ?: "" else "")
            put("timestamp", System.currentTimeMillis())
        }
        emitMacroStep(stepObj.toString())
    }

    override fun onInterrupt() {
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    fun captureHierarchyJson(): String {
        val root = rootInActiveWindow ?: return "{\"nodes\":[]}"
        val dm = resources.displayMetrics
        val nodesArray = JSONArray()
        traverseNode(root, nodesArray, 0, dm.widthPixels.coerceAtLeast(1), dm.heightPixels.coerceAtLeast(1))
        var seqId = 1
        val indexedNodes = JSONArray()
        for (i in 0 until nodesArray.length()) {
            val n = nodesArray.getJSONObject(i)
            n.put("tag", seqId++)
            indexedNodes.put(n)
        }
        val result = JSONObject().apply {
            put("packageName", root.packageName?.toString() ?: "")
            put("screenWidth", dm.widthPixels)
            put("screenHeight", dm.heightPixels)
            put("nodes", indexedNodes)
        }
        return result.toString()
    }

    private fun traverseNode(
        node: AccessibilityNodeInfo?,
        out: JSONArray,
        depth: Int,
        screenW: Int,
        screenH: Int
    ) {
        if (node == null || depth > 14 || out.length() >= 180) return
        val text = node.text?.toString()?.trim() ?: ""
        val desc = node.contentDescription?.toString()?.trim() ?: ""
        val viewId = node.viewIdResourceName ?: ""
        if (text.isNotEmpty() || desc.isNotEmpty() || node.isClickable || node.isEditable) {
            val rect = Rect()
            node.getBoundsInScreen(rect)
            if (rect.width() > 0 && rect.height() > 0) {
                val obj = JSONObject().apply {
                    put("viewId", viewId)
                    put("className", node.className?.toString() ?: "")
                    put("text", text)
                    put("desc", desc)
                    put("clickable", node.isClickable)
                    put("editable", node.isEditable)
                    put("centerX", rect.centerX())
                    put("centerY", rect.centerY())
                    val bounds = JSONArray().put(rect.left).put(rect.top).put(rect.right).put(rect.bottom)
                    put("bounds", bounds)
                }
                out.put(obj)
            }
        }
        for (i in 0 until node.childCount) {
            traverseNode(node.getChild(i), out, depth + 1, screenW, screenH)
        }
    }

    fun injectTextIntoFocusedNode(text: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: findFirstEditable(root) ?: return false
        val args = Bundle()
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    private fun findFirstEditable(node: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
        if (node == null) return null
        if (node.isEditable) return node
        for (i in 0 until node.childCount) {
            val found = findFirstEditable(node.getChild(i))
            if (found != null) return found
        }
        return null
    }

    fun executeActionJson(actionJson: String): Boolean {
        val obj = JSONObject(actionJson)
        val dm = resources.displayMetrics
        return when (obj.optString("type").uppercase()) {
            "TAP" -> {
                val x = (obj.optDouble("normX", 0.5) * dm.widthPixels).toFloat()
                val y = (obj.optDouble("normY", 0.5) * dm.heightPixels).toFloat()
                dispatchBezierTap(x, y)
            }
            "SWIPE" -> {
                val x1 = (obj.optDouble("x1", 0.5) * dm.widthPixels).toFloat()
                val y1 = (obj.optDouble("y1", 0.8) * dm.heightPixels).toFloat()
                val x2 = (obj.optDouble("x2", 0.5) * dm.widthPixels).toFloat()
                val y2 = (obj.optDouble("y2", 0.2) * dm.heightPixels).toFloat()
                dispatchBezierSwipe(x1, y1, x2, y2, obj.optLong("durationMs", 280L))
            }
            "TYPE" -> injectTextIntoFocusedNode(obj.optString("text", ""))
            "BACK" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "HOME" -> performGlobalAction(GLOBAL_ACTION_HOME)
            "RECENTS" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
            "RECORD_START" -> {
                isRecordingMacro = true
                true
            }
            "RECORD_STOP" -> {
                isRecordingMacro = false
                true
            }
            else -> false
        }
    }

    private fun dispatchBezierTap(x: Float, y: Float): Boolean {
        val path = Path().apply {
            moveTo((x - 3f).coerceAtLeast(1f), (y - 3f).coerceAtLeast(1f))
            quadTo(x - 1f, y + 2f, x, y)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 120L)
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    private fun dispatchBezierSwipe(x1: Float, y1: Float, x2: Float, y2: Float, durationMs: Long): Boolean {
        val ctrlX = (x1 + x2) / 2f + 18f
        val ctrlY = (y1 + y2) / 2f
        val path = Path().apply {
            moveTo(x1, y1)
            quadTo(ctrlX, ctrlY, x2, y2)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs.coerceAtLeast(100L))
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun findAndTapByAnchorOrCoords(viewId: String, textAnchor: String, normX: Float, normY: Float): Boolean {
        val root = rootInActiveWindow ?: return dispatchBezierTap(normX * resources.displayMetrics.widthPixels, normY * resources.displayMetrics.heightPixels)
        val dm = resources.displayMetrics
        val foundNode = (if (viewId.isNotBlank()) findNodeByViewId(root, viewId) else null)
            ?: (if (textAnchor.isNotBlank()) findNodeByText(root, textAnchor) else null)

        if (foundNode != null) {
            val rect = Rect()
            foundNode.getBoundsInScreen(rect)
            if (rect.width() > 0 && rect.height() > 0) {
                return dispatchBezierTap(rect.centerX().toFloat(), rect.centerY().toFloat())
            }
        }
        return dispatchBezierTap(normX * dm.widthPixels, normY * dm.heightPixels)
    }

    private fun findNodeByViewId(node: AccessibilityNodeInfo?, targetId: String): AccessibilityNodeInfo? {
        if (node == null) return null
        if (targetId == node.viewIdResourceName) return node
        for (i in 0 until node.childCount) {
            val match = findNodeByViewId(node.getChild(i), targetId)
            if (match != null) return match
        }
        return null
    }

    private fun findNodeByText(node: AccessibilityNodeInfo?, targetText: String): AccessibilityNodeInfo? {
        if (node == null) return null
        val txt = node.text?.toString() ?: ""
        val desc = node.contentDescription?.toString() ?: ""
        if (txt.contains(targetText, true) || desc.contains(targetText, true)) return node
        for (i in 0 until node.childCount) {
            val match = findNodeByText(node.getChild(i), targetText)
            if (match != null) return match
        }
        return null
    }

    fun emitMacroStep(stepJson: String) {
        try {
            val reactApp = application as? ReactApplication ?: return
            val ctx = reactApp.reactNativeHost.reactInstanceManager.currentReactContext ?: return
            if (ctx.hasActiveReactInstance()) {
                val map = Arguments.createMap()
                map.putString("stepJson", stepJson)
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("VORTEX_USER_STEP_RECORDED", map)
            }
        } catch (_: Exception) {
        }
    }

    fun wakeAndUnlockDevice() {
        val pm = getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        val wl = pm.newWakeLock(
            android.os.PowerManager.FULL_WAKE_LOCK or
                    android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP or
                    android.os.PowerManager.ON_AFTER_RELEASE,
            "VORTEX::WakeLock"
        )
        try {
            wl.acquire(3000L)
        } catch (_: Exception) {}
        try {
            val activity = VortexFloatingService.activeActivityInstance
            if (activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val km = getSystemService(Context.KEYGUARD_SERVICE) as android.os.KeyguardManager
                km.requestDismissKeyguard(activity, null)
            }
        } catch (_: Exception) {}
    }

    fun showFloatingHudCard(text: String) {
        val intent = Intent(this, VortexFloatingService::class.java).apply {
            action = "com.vortex.app.ACTION_SHOW_HUD_RESULT"
            putExtra("resultText", text)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
    }

    fun setUserWorkflowRecording(enabled: Boolean) {
        isRecordingMacro = enabled
    }
}
