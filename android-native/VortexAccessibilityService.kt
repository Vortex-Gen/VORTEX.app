package com.vortex.app

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class VortexAccessibilityService : AccessibilityService() {

    companion object {
        var instance: VortexAccessibilityService? = null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    }

    override fun onInterrupt() {
    }

    fun clickAt(x: Float, y: Float, callback: (Boolean) -> Unit) {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
            val path = Path().apply {
                moveTo(x, y)
            }
            val stroke = GestureDescription.StrokeDescription(path, 0, 50)
            val desc = GestureDescription.Builder().addStroke(stroke).build()
            dispatchGesture(desc, object : GestureResultCallback() {
                override fun onCompleted(gestureDescription: GestureDescription?) {
                    super.onCompleted(gestureDescription)
                    callback(true)
                }
                override fun onCancelled(gestureDescription: GestureDescription?) {
                    super.onCancelled(gestureDescription)
                    callback(false)
                }
            }, null)
        } else {
            callback(false)
        }
    }

    fun dumpNodeTree(): String {
        val root = rootInActiveWindow ?: return "{}"
        val sb = StringBuilder()
        dumpNode(root, 0, sb)
        root.recycle()
        return sb.toString()
    }

    private fun dumpNode(node: AccessibilityNodeInfo, depth: Int, sb: StringBuilder) {
        val indent = "  ".repeat(depth)
        sb.append("$indent[${node.className}] id:${node.viewIdResourceName} text:${node.text} desc:${node.contentDescription}\n")
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                dumpNode(child, depth + 1, sb)
                child.recycle()
            }
        }
    }
}
