package com.vortex.app

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.text.method.ScrollingMovementMethod
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.LinearInterpolator
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlin.math.abs
import kotlin.math.sin

class VortexFloatingService : Service() {

    private lateinit var windowManager: WindowManager
    private var orbView: View? = null
    private var sheetContainer: LinearLayout? = null
    private var orbParams: WindowManager.LayoutParams? = null
    private var sheetParams: WindowManager.LayoutParams? = null
    private var waveformView: WaveformBarsView? = null
    private var waveformAnimator: ValueAnimator? = null
    private var isStealthMode = false
    private var isSheetVisible = false

    companion object {
        private const val CHANNEL_ID = "vortex_overlay_channel"
        private const val NOTIF_ID = 5011
        private const val ACTION_SHOW_HUD_RESULT = "com.vortex.app.ACTION_SHOW_HUD_RESULT"
        private const val ACTION_KEEP_AWAKE = "com.vortex.app.ACTION_KEEP_AWAKE"
        private const val ACTION_OPEN_SHEET = "ACTION_OPEN_SHEET"
        private val mainHandler = Handler(Looper.getMainLooper())
        @Volatile private var activeInstance: VortexFloatingService? = null
        private var statusBadgeView: TextView? = null
        private var streamBodyView: TextView? = null
        private var wakeLock: android.os.PowerManager.WakeLock? = null

        @JvmStatic
        fun openOverlayFromWakeword(context: Context) {
            mainHandler.post {
                val inst = activeInstance
                if (inst != null) {
                    inst.expandToBottomSheet("Listening...")
                } else {
                    val intent = Intent(context, VortexFloatingService::class.java)
                    intent.action = "ACTION_OPEN_SHEET"
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        context.startForegroundService(intent)
                    } else {
                        context.startService(intent)
                    }
                }
            }
        }

        @JvmStatic
        fun updateSheetContent(streamingText: String, state: String) {
            mainHandler.post {
                statusBadgeView?.text = state.uppercase()
                if (streamingText.isNotEmpty()) {
                    streamBodyView?.text = streamingText
                }
            }
        }

        @JvmStatic
        fun collapseToOrb() {
            mainHandler.post {
                activeInstance?.hideBottomSheet()
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        activeInstance = this
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIF_ID,
                buildNotification(),
                android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC or
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIF_ID, buildNotification())
        }
        setupOrbView()
        setupBottomSheetView()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        isStealthMode = intent?.getBooleanExtra("stealthMode", false) ?: isStealthMode
        if (orbView == null && VortexMiuiGuardian.canDrawOverlays(this)) {
            setupOrbView()
        }
        orbView?.alpha = if (isStealthMode) 0.20f else 0.40f
        
        when (intent?.action) {
            ACTION_OPEN_SHEET,
            "com.vortex.app.ACTION_ACTIVATE_ASSISTANT" -> expandToBottomSheet("Listening...")
            ACTION_SHOW_HUD_RESULT -> {
                val text = intent.getStringExtra("resultText") ?: ""
                expandToBottomSheet("RESULT")
                updateSheetContent(text, "RESULT")
            }
            ACTION_KEEP_AWAKE -> {
                val enabled = intent.getBooleanExtra("enabled", true)
                if (enabled) {
                    acquireWakeLock()
                } else {
                    releaseWakeLock()
                }
            }
        }
        return START_STICKY
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        wakeLock = pm.newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "VORTEX::KeepAwake").apply {
            acquire(10 * 60 * 1000L)
        }
    }

    private fun releaseWakeLock() {
        if (wakeLock?.isHeld == true) {
            wakeLock?.release()
        }
        wakeLock = null
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    private fun overlayWindowType(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun setupOrbView() {
        if (orbView != null || !VortexMiuiGuardian.canDrawOverlays(this)) return
        val size = dp(48)
        val capsule = object : View(this) {
            private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.parseColor("#0A0D14")
            }
            private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = dp(2).toFloat()
                shader = LinearGradient(
                    0f, 0f, size.toFloat(), size.toFloat(),
                    Color.parseColor("#38BDF8"),
                    Color.parseColor("#818CF8"),
                    Shader.TileMode.CLAMP
                )
            }
            private val corePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.parseColor("#38BDF8")
            }

            override fun onDraw(canvas: Canvas) {
                val cx = width / 2f
                val cy = height / 2f
                val r = (width / 2f) - dp(2)
                canvas.drawCircle(cx, cy, r, bgPaint)
                canvas.drawCircle(cx, cy, r, ringPaint)
                canvas.drawCircle(cx, cy, dp(6).toFloat(), corePaint)
            }
        }
        capsule.alpha = if (isStealthMode) 0.20f else 0.40f

        val params = WindowManager.LayoutParams(
            size,
            size,
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        )
        params.gravity = Gravity.TOP or Gravity.START
        params.x = 0
        params.y = dp(240)

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var moved = false

        capsule.setOnTouchListener { _, event ->
            val screenWidth = resources.displayMetrics.widthPixels
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    moved = false
                    capsule.alpha = 0.90f
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - initialTouchX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > 8 || abs(dy) > 8) moved = true
                    params.x = (initialX + dx).coerceIn(0, screenWidth - size)
                    params.y = (initialY + dy).coerceAtLeast(dp(32))
                    windowManager.updateViewLayout(capsule, params)
                    true
                }
                MotionEvent.ACTION_UP -> {
                    capsule.alpha = if (isStealthMode) 0.20f else 0.40f
                    if (!moved) {
                        expandToBottomSheet("Listening...")
                    } else {
                        params.x = if (params.x + size / 2 < screenWidth / 2) 0 else screenWidth - size
                        windowManager.updateViewLayout(capsule, params)
                    }
                    true
                }
                else -> false
            }
        }

        try {
            orbParams = params
            orbView = capsule
            windowManager.addView(capsule, params)
        } catch (_: Exception) {
            orbView = null
        }
    }

    private fun setupBottomSheetView() {
        if (sheetContainer != null) return
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(12), dp(18), dp(18))
            val radius = dp(24).toFloat()
            background = GradientDrawable().apply {
                setColor(0xEB0A0D14.toInt())
                cornerRadii = floatArrayOf(radius, radius, radius, radius, 0f, 0f, 0f, 0f)
                setStroke(dp(1), 0x4438BDF8)
            }
        }

        val handle = View(this).apply {
            background = GradientDrawable().apply {
                setColor(0x5594A3B8)
                cornerRadius = dp(3).toFloat()
            }
        }
        val handleParams = LinearLayout.LayoutParams(dp(42), dp(4)).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            bottomMargin = dp(10)
        }
        root.addView(handle, handleParams)

        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val titleText = TextView(this).apply {
            text = "VORTEX"
            setTextColor(Color.parseColor("#F8FAFC"))
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            letterSpacing = 0.12f
        }
        val badge = TextView(this).apply {
            text = "READY"
            setTextColor(Color.parseColor("#38BDF8"))
            textSize = 11f
            typeface = Typeface.MONOSPACE
            setPadding(dp(10), dp(3), dp(10), dp(3))
            background = GradientDrawable().apply {
                setColor(0x2238BDF8)
                cornerRadius = dp(12).toFloat()
            }
        }
        statusBadgeView = badge
        val spacer = View(this)
        val closeBtn = TextView(this).apply {
            text = "CLOSE"
            setTextColor(Color.parseColor("#94A3B8"))
            textSize = 11f
            setPadding(dp(10), dp(4), dp(4), dp(4))
            setOnClickListener { hideBottomSheet() }
        }
        headerRow.addView(titleText)
        headerRow.addView(badge, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            leftMargin = dp(10)
        })
        headerRow.addView(spacer, LinearLayout.LayoutParams(0, 1, 1f))
        headerRow.addView(closeBtn)
        root.addView(headerRow)

        val wave = WaveformBarsView(this)
        waveformView = wave
        root.addView(wave, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(34)).apply {
            topMargin = dp(10)
            bottomMargin = dp(8)
        })

        val bodyText = TextView(this).apply {
            text = "Say a command or tap a quick action below..."
            setTextColor(Color.parseColor("#E2E8F0"))
            textSize = 14f
            maxLines = 8
            isVerticalScrollBarEnabled = true
            movementMethod = ScrollingMovementMethod()
        }
        streamBodyView = bodyText
        root.addView(bodyText, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(12)
        })

        val chipsScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
        }
        val chipsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        val chipLabels = listOf("Voice", "Read Screen", "Doubt Lens", "Optimize RAM", "Toggle Torch", "Toggle Wi-Fi", "Open Chat", "Copy", "Inject")
        for (label in chipLabels) {
            val chip = TextView(this).apply {
                text = label
                setTextColor(Color.parseColor("#F8FAFC"))
                textSize = 12f
                setPadding(dp(14), dp(7), dp(14), dp(7))
                background = GradientDrawable().apply {
                    setColor(0x1E38BDF8)
                    cornerRadius = dp(16).toFloat()
                    setStroke(dp(1), 0x4438BDF8)
                }
                setOnClickListener { handleQuickChip(label) }
            }
            chipsRow.addView(chip, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                rightMargin = dp(8)
            })
        }
        chipsScroll.addView(chipsRow)
        root.addView(chipsScroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(10)
        })

        val inputRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(4), dp(8), dp(4))
            background = GradientDrawable().apply {
                setColor(0xFF111827.toInt())
                cornerRadius = dp(20).toFloat()
                setStroke(dp(1), 0x3394A3B8)
            }
        }
        val inputBox = EditText(this).apply {
            hint = "Ask VORTEX inline..."
            setHintTextColor(Color.parseColor("#64748B"))
            setTextColor(Color.parseColor("#F8FAFC"))
            textSize = 14f
            background = null
            imeOptions = EditorInfo.IME_ACTION_SEND
            setSingleLine(true)
            setOnEditorActionListener { _, actionId, _ ->
                if (actionId == EditorInfo.IME_ACTION_SEND) {
                    val query = text.toString().trim()
                    if (query.isNotEmpty()) {
                        setText("")
                        statusBadgeView?.text = "THINKING"
                        streamBodyView?.text = query
                        emitJsOverlayEvent("SUBMIT_QUERY", query)
                    }
                    true
                } else {
                    false
                }
            }
        }
        val sendBtn = TextView(this).apply {
            text = "SEND"
            setTextColor(Color.parseColor("#0A0D14"))
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(12), dp(6), dp(12), dp(6))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#38BDF8"))
                cornerRadius = dp(14).toFloat()
            }
            setOnClickListener {
                val query = inputBox.text.toString().trim()
                if (query.isNotEmpty()) {
                    inputBox.setText("")
                    statusBadgeView?.text = "THINKING"
                    streamBodyView?.text = query
                    emitJsOverlayEvent("SUBMIT_QUERY", query)
                }
            }
        }
        inputRow.addView(inputBox, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        inputRow.addView(sendBtn)
        root.addView(inputRow)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        )
        params.gravity = Gravity.BOTTOM
        params.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE

        sheetContainer = root
        sheetParams = params
    }

    private fun expandToBottomSheet(initialState: String) {
        if (!VortexMiuiGuardian.canDrawOverlays(this)) return
        val sheet = sheetContainer ?: return
        val params = sheetParams ?: return
        statusBadgeView?.text = initialState.uppercase()
        if (!isSheetVisible) {
            try {
                orbView?.visibility = View.GONE
                windowManager.addView(sheet, params)
                isSheetVisible = true
                startWaveAnimation()
            } catch (_: Exception) {}
        }
    }

    private fun hideBottomSheet() {
        val sheet = sheetContainer ?: return
        if (isSheetVisible) {
            waveformAnimator?.cancel()
            waveformAnimator = null
            windowManager.removeView(sheet)
            isSheetVisible = false
            orbView?.visibility = View.VISIBLE
        }
    }

    private fun handleQuickChip(label: String) {
        when (label) {
            "Copy" -> {
                val content = streamBodyView?.text?.toString() ?: ""
                val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                val clip = android.content.ClipData.newPlainText("Vortex Result", content)
                clipboard.setPrimaryClip(clip)
                statusBadgeView?.text = "COPIED"
            }
            "Voice" -> {
                statusBadgeView?.text = "LISTENING"
                emitOrbActionEvent("VOICE_CAPTURE", "")
            }
            "Read Screen" -> {
                statusBadgeView?.text = "READING SCREEN"
                val tree = VortexAccessibilityService.instance?.captureHierarchyJson() ?: "{}"
                emitJsOverlayEvent("READ_SCREEN", tree)
                emitOrbActionEvent("SILENT_SCAN", tree)
            }
            "Doubt Lens" -> {
                statusBadgeView?.text = "SOLVING SCREEN"
                val tree = VortexAccessibilityService.instance?.captureHierarchyJson() ?: "{}"
                emitJsOverlayEvent("DOUBT_LENS", tree)
            }
            "Optimize RAM" -> {
                statusBadgeType("OPTIMIZING")
                emitJsOverlayEvent("OPTIMIZE_RAM", "free_cache")
            }
            "Toggle Torch" -> {
                emitJsOverlayEvent("TOGGLE_TORCH", "toggle")
            }
            "Toggle Wi-Fi" -> {
                emitJsOverlayEvent("TOGGLE_WIFI", "toggle")
            }
            "Open Chat" -> {
                hideBottomSheet()
                val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
                launchIntent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                if (launchIntent != null) startActivity(launchIntent)
            }
            "Inject" -> {
                val content = streamBodyView?.text?.toString() ?: ""
                val injected = VortexAccessibilityService.instance?.injectTextIntoFocusedNode(content) ?: false
                statusBadgeType(if (injected) "INJECTED" else "NO FOCUS FIELD")
            }
        }
    }

    private fun statusBadgeType(text: String) {
        statusBadgeView?.text = text
    }

    private fun emitJsOverlayEvent(action: String, payload: String) {
        try {
            val reactApp = application as? ReactApplication ?: return
            val ctx = reactApp.reactNativeHost.reactInstanceManager.currentReactContext ?: return
            if (ctx.hasActiveReactInstance()) {
                val map = Arguments.createMap()
                map.putString("action", action)
                map.putString("payload", payload)
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("onOverlayAction", map)
            }
        } catch (_: Exception) {
        }
    }

    private fun startWaveAnimation() {
        waveformAnimator?.cancel()
        waveformAnimator = ValueAnimator.ofFloat(0f, 6.28318f).apply {
            duration = 1100L
            repeatCount = ValueAnimator.INFINITE
            interpolator = LinearInterpolator()
            addUpdateListener { anim ->
                waveformView?.phase = anim.animatedValue as Float
                waveformView?.invalidate()
            }
            start()
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "VORTEX Ambient Overlay",
                NotificationManager.IMPORTANCE_LOW
            )
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val intent = packageManager.getLaunchIntentForPackage(packageName) ?: Intent()
        val pi = PendingIntent.getActivity(
            this,
            5012,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("VORTEX Ambient OS Active")
            .setContentText("Zero-beep wakeword & floating capsule ready")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(pi)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        waveformAnimator?.cancel()
        if (isSheetVisible && sheetContainer != null) {
            try {
                windowManager.removeView(sheetContainer)
            } catch (_: Exception) {
            }
        }
        if (orbView != null) {
            try {
                windowManager.removeView(orbView)
            } catch (_: Exception) {
            }
        }
        statusBadgeView = null
        streamBodyView = null
        activeInstance = null
        super.onDestroy()
    }

    private class WaveformBarsView(context: Context) : View(context) {
        var phase: Float = 0f
        private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#38BDF8")
        }
        private val rect = RectF()

        override fun onDraw(canvas: Canvas) {
            val count = 14
            val gap = width / (count * 2f + 1f)
            val maxH = height.toFloat()
            for (i in 0 until count) {
                val wave = 0.25f + 0.75f * abs(sin(phase + i * 0.55f))
                val barH = (maxH * wave).coerceAtLeast(6f)
                val left = gap + i * (gap * 2f)
                val top = (maxH - barH) / 2f
                rect.set(left, top, left + gap, top + barH)
                canvas.drawRoundRect(rect, gap / 2f, gap / 2f, barPaint)
            }
        }
    }

    private fun emitOrbActionEvent(action: String, payload: String) {
        try {
            val reactApp = application as? ReactApplication ?: return
            val ctx = reactApp.reactNativeHost.reactInstanceManager.currentReactContext ?: return
            if (ctx.hasActiveReactInstance()) {
                val map = Arguments.createMap().apply {
                    putString("action", action)
                    putString("payload", payload)
                }
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("VORTEX_ORB_ACTION", map)
            }
        } catch (_: Exception) {}
    }
}
