package com.vortex.app

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class VortexAccessibilityService : AccessibilityService() {

    companion object {
        var instance: VortexAccessibilityService? = null
            private set
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onUnbind(intent: android.content.Intent?): Boolean {
        instance = null
        return super.onUnbind(intent)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        try {
            if (event == null) return
            val eventType = event.eventType
            if (eventType == AccessibilityEvent.TYPE_VIEW_CLICKED || eventType == AccessibilityEvent.TYPE_VIEW_FOCUSED) {
                val sourceNode = event.source
                sourceNode?.recycle()
            }
        } catch (e: Exception) {
        }
    }

    override fun onInterrupt() {
        instance = null
    }

    fun clickAt(x: Float, y: Float, callback: (Boolean) -> Unit) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                val path = Path().apply {
                    moveTo(x, y)
                }
                val stroke = GestureDescription.StrokeDescription(path, 0, 50)
                val desc = GestureDescription.Builder().addStroke(stroke).build()
                dispatchGesture(desc, object : GestureResultCallback() {
                    override fun onCompleted(gestureDescription: GestureDescription?) {
                        super.onCompleted(gestureDescription)
                        try { callback(true) } catch (e: Exception) {}
                    }
                    override fun onCancelled(gestureDescription: GestureDescription?) {
                        super.onCancelled(gestureDescription)
                        try { callback(false) } catch (e: Exception) {}
                    }
                }, null)
            } else {
                callback(false)
            }
        } catch (e: Exception) {
            callback(false)
        }
    }

    fun swipe(startX: Float, startY: Float, endX: Float, endY: Float, durationMs: Long, callback: (Boolean) -> Unit) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                val path = Path().apply {
                    moveTo(startX, startY)
                    cubicTo(
                        startX + (endX - startX) * 0.25f,
                        startY + (endY - startY) * 0.1f - 30f,
                        startX + (endX - startX) * 0.75f,
                        startY + (endY - startY) * 0.9f + 30f,
                        endX,
                        endY
                    )
                }
                val stroke = GestureDescription.StrokeDescription(path, 0, durationMs)
                val desc = GestureDescription.Builder().addStroke(stroke).build()
                dispatchGesture(desc, object : GestureResultCallback() {
                    override fun onCompleted(gestureDescription: GestureDescription?) {
                        super.onCompleted(gestureDescription)
                        try { callback(true) } catch (e: Exception) {}
                    }
                    override fun onCancelled(gestureDescription: GestureDescription?) {
                        super.onCancelled(gestureDescription)
                        try { callback(false) } catch (e: Exception) {}
                    }
                }, null)
            } else {
                callback(false)
            }
        } catch (e: Exception) {
            callback(false)
        }
    }

    fun performGlobalBack(): Boolean {
        try {
            return performGlobalAction(GLOBAL_ACTION_BACK)
        } catch (e: Exception) {
            return false
        }
    }

    fun performGlobalHome(): Boolean {
        try {
            return performGlobalAction(GLOBAL_ACTION_HOME)
        } catch (e: Exception) {
            return false
        }
    }

    fun performGlobalRecents(): Boolean {
        try {
            return performGlobalAction(GLOBAL_ACTION_RECENTS)
        } catch (e: Exception) {
            return false
        }
    }

    fun performGlobalNotifications(): Boolean {
        try {
            return performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)
        } catch (e: Exception) {
            return false
        }
    }

    fun dumpNodeTree(): String {
        try {
            val root = rootInActiveWindow ?: return "{}"
            val sb = StringBuilder()
            sb.append("{")
            sb.append("\"root\":")
            dumpNodeJson(root, 0, sb)
            sb.append("}")
            root.recycle()
            return sb.toString()
        } catch (e: Exception) {
            return "{}"
        }
    }

    private fun dumpNodeJson(node: AccessibilityNodeInfo, depth: Int, sb: StringBuilder) {
        try {
            if (depth > 25) {
                sb.append("{\"className\":\"MaxDepthExceeded\",\"viewId\":\"\",\"text\":\"\",\"desc\":\"\",\"clickable\":false,\"editable\":false,\"bounds\":{\"left\":0,\"top\":0,\"right\":0,\"bottom\":0},\"children\":[]}")
                return
            }
            val className = node.className?.toString()?.replace("\"", "\\\"") ?: ""
            val viewId = node.viewIdResourceName?.toString()?.replace("\"", "\\\"") ?: ""
            val text = node.text?.toString()?.replace("\"", "\\\"") ?: ""
            val desc = node.contentDescription?.toString()?.replace("\"", "\\\"") ?: ""
            val isClickable = node.isClickable
            val isEditable = node.isEditable
            val bounds = Rect()
            node.getBoundsInScreen(bounds)

            sb.append("{")
            sb.append("\"className\":\"$className\",")
            sb.append("\"viewId\":\"$viewId\",")
            sb.append("\"text\":\"$text\",")
            sb.append("\"desc\":\"$desc\",")
            sb.append("\"clickable\":$isClickable,")
            sb.append("\"editable\":$isEditable,")
            sb.append("\"bounds\":{\"left\":${bounds.left},\"top\":${bounds.top},\"right\":${bounds.right},\"bottom\":${bounds.bottom}},")
            sb.append("\"children\":[")

            val childCount = node.childCount
            for (i in 0 until childCount) {
                try {
                    val child = node.getChild(i)
                    if (child != null) {
                        dumpNodeJson(child, depth + 1, sb)
                        if (i < childCount - 1) {
                            sb.append(",")
                        }
                        child.recycle()
                    }
                } catch (ex: Exception) {
                }
            }
            sb.append("]")
            sb.append("}")
        } catch (e: Exception) {
            sb.append("{\"className\":\"Error\",\"viewId\":\"\",\"text\":\"\",\"desc\":\"\",\"clickable\":false,\"editable\":false,\"bounds\":{\"left\":0,\"top\":0,\"right\":0,\"bottom\":0},\"children\":[]}")
        }
    }

    fun findNodeByText(text: String): AccessibilityNodeInfo? {
        try {
            val root = rootInActiveWindow ?: return null
            val result = searchNodeByTextRecursive(root, text)
            if (result != root) {
                root.recycle()
            }
            return result
        } catch (e: Exception) {
            return null
        }
    }

    private fun searchNodeByTextRecursive(node: AccessibilityNodeInfo, text: String): AccessibilityNodeInfo? {
        try {
            val nodeText = node.text?.toString() ?: ""
            val nodeDesc = node.contentDescription?.toString() ?: ""
            if (nodeText.contains(text, true) || nodeDesc.contains(text, true)) {
                return node
            }
            for (i in 0 until node.childCount) {
                try {
                    val child = node.getChild(i)
                    if (child != null) {
                        val found = searchNodeByTextRecursive(child, text)
                        if (found != null) {
                            return found
                        }
                        child.recycle()
                    }
                } catch (ex: Exception) {
                }
            }
        } catch (e: Exception) {
        }
        return null
    }

    fun inputText(node: AccessibilityNodeInfo, text: String): Boolean {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Lollipop) {
                val arguments = Bundle().apply {
                    putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
                }
                return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
            }
        } catch (e: Exception) {
        }
        return false
    }

    fun injectTextIntoFocusedNode(text: String, callback: (Boolean) -> Unit) {
        try {
            val root = rootInActiveWindow
            if (root == null) {
                callback(false)
                return
            }
            val focusedNode = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            if (focusedNode != null && focusedNode.isEditable) {
                val success = inputText(focusedNode, text)
                focusedNode.recycle()
                root.recycle()
                callback(success)
                return
            }
            val editableNode = findEditableNodeRecursive(root)
            if (editableNode != null) {
                val success = inputText(editableNode, text)
                editableNode.recycle()
                root.recycle()
                callback(success)
                return
            }
            root.recycle()
            callback(false)
        } catch (e: Exception) {
            callback(false)
        }
    }

    private fun findEditableNodeRecursive(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        try {
            if (node.isEditable && node.isEnabled) {
                return node
            }
            for (i in 0 until node.childCount) {
                try {
                    val child = node.getChild(i)
                    if (child != null) {
                        val found = findEditableNodeRecursive(child)
                        if (found != null) {
                            return found
                        }
                        child.recycle()
                    }
                } catch (ex: Exception) {
                }
            }
        } catch (e: Exception) {
        }
        return null
    }

    fun autoUnlockDevice(pinOrPassword: String, callback: (Boolean) -> Unit) {
        try {
            val root = rootInActiveWindow
            if (root == null) {
                callback(false)
                return
            }
            val passwordNode = findPasswordNodeRecursive(root)
            if (passwordNode != null) {
                val success = inputText(passwordNode, pinOrPassword)
                passwordNode.recycle()
                root.recycle()
                if (success) {
                    try {
                        val enterNode = findNodeByText("Enter") ?: findNodeByText("OK")
                        if (enterNode != null) {
                            enterNode.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                            enterNode.recycle()
                        }
                    } catch (e: Exception) {
                    }
                }
                callback(success)
                return
            }
            
            for (char in pinOrPassword) {
                val digitNode = findNodeByText(char.toString())
                if (digitNode != null) {
                    digitNode.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                    digitNode.recycle()
                    try {
                        Thread.sleep(150)
                    } catch (e: Exception) {
                    }
                }
            }
            root.recycle()
            callback(true)
        } catch (e: Exception) {
            callback(false)
        }
    }

    private fun findPasswordNodeRecursive(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        try {
            val className = node.className?.toString() ?: ""
            if (node.isPassword || className.contains("EditText", true) || className.contains("TextInput", true)) {
                return node
            }
            for (i in 0 until node.childCount) {
                try {
                    val child = node.getChild(i)
                    if (child != null) {
                        val found = findPasswordNodeRecursive(child)
                        if (found != null) {
                            return found
                        }
                        child.recycle()
                    }
                } catch (ex: Exception) {
                }
            }
        } catch (e: Exception) {
        }
        return null
    }

    private fun dumpNode(node: AccessibilityNodeInfo, depth: Int, sb: StringBuilder) {
        try {
            val indent = "  ".repeat(depth)
            sb.append("$indent[${node.className}] id:${node.viewIdResourceName} text:${node.text} desc:${node.contentDescription}\n")
            for (i in 0 until node.childCount) {
                try {
                    val child = node.getChild(i)
                    if (child != null) {
                        dumpNode(child, depth + 1, sb)
                        child.recycle()
                    }
                } catch (ex: Exception) {
                }
            }
        } catch (e: Exception) {
        }
    }
}
