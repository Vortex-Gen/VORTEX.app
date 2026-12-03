package com.vortex.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.animation.ValueAnimator
import android.content.res.Resources
import android.widget.LinearLayout
import android.widget.TextView
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.Handler
import android.os.Looper
import java.util.Random

class VortexFloatingService : Service() {

    private var windowManager: WindowManager? = null
    private var floatView: FrameLayout? = null
    private var bottomSheetView: LinearLayout? = null
    private var waveformCanvasView: WaveformCanvasView? = null
    private var streamingResponseView: TextView? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var bottomSheetParams: WindowManager.LayoutParams? = null

    private var initialX = 0
    private var initialY = 0
    private var initialTouchX = 0f
    private var initialTouchY = 0f
    private var isDragging = false
    private var pulseAnimator: ValueAnimator? = null
    private var isExpanded = false
    private val handler = Handler(Looper.getMainLooper())
    private var streamingRunnable: Runnable? = null

    companion object {
        private const val CHANNEL_ID = "vortex_floating_channel"
        private const val NOTIFICATION_ID = 1337
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        try {
            startForegroundServiceNotification()
            initializeWindowManager()
            createFloatingView()
            setupTouchListener()
            startPulseAnimation()
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun startForegroundServiceNotification() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Vortex Floating Service",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Active overlay for Vortex Assistant"
                    enableLights(false)
                    enableVibration(false)
                }
                val manager = getSystemService(NotificationManager::class.java)
                manager?.createNotificationChannel(channel)

                val notification = Notification.Builder(this, CHANNEL_ID)
                    .setContentTitle("Vortex Active")
                    .setContentText("Floating overlay is running")
                    .setSmallIcon(android.R.drawable.ic_menu_compass)
                    .build()

                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun initializeWindowManager() {
        try {
            windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
            floatView = FrameLayout(this).apply {
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Color.parseColor("#E60A0D14"))
                    setStroke(3, Color.parseColor("#00F0FF"))
                }
                alpha = 0.9f
            }

            val density = Resources.getSystem().displayMetrics.density
            val size = (56 * density).toInt()

            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                WindowManager.LayoutParams.TYPE_PHONE
            }

            layoutParams = WindowManager.LayoutParams(
                size,
                size,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or 
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                x = 50
                y = 300
            }

            windowManager?.addView(floatView, layoutParams)
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun createFloatingView() {
        try {
            val density = Resources.getSystem().displayMetrics.density
            val innerCircle = FrameLayout(this).apply {
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Color.parseColor("#3300F0FF"))
                }
            }
            val innerParams = FrameLayout.LayoutParams(
                (32 * density).toInt(),
                (32 * density).toInt(),
                Gravity.CENTER
            )
            floatView?.addView(innerCircle, innerParams)
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun setupTouchListener() {
        floatView?.setOnTouchListener(object : View.OnTouchListener {
            private var touchStartTime = 0L

            override fun onTouch(v: View, event: MotionEvent): Boolean {
                try {
                    when (event.action) {
                        MotionEvent.ACTION_DOWN -> {
                            initialX = layoutParams?.x ?: 0
                            initialY = layoutParams?.y ?: 0
                            initialTouchX = event.rawX
                            initialTouchY = event.rawY
                            touchStartTime = System.currentTimeMillis()
                            isDragging = false
                            return true
                        }
                        MotionEvent.ACTION_MOVE -> {
                            val deltaX = (event.rawX - initialTouchX).toInt()
                            val deltaY = (event.rawY - initialTouchY).toInt()
                            if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) {
                                isDragging = true
                            }
                            layoutParams?.let { params ->
                                params.x = initialX + deltaX
                                params.y = initialY + deltaY
                                try {
                                    windowManager?.updateViewLayout(floatView, params)
                                } catch (e: Exception) {
                                    e.printStackTrace()
                                }
                            }
                            return true
                        }
                        MotionEvent.ACTION_UP -> {
                            if (!isDragging && (System.currentTimeMillis() - touchStartTime) < 200) {
                                toggleBottomSheet()
                            } else {
                                snapToEdge()
                            }
                            return true
                        }
                    }
                } catch (e: Exception) {
                    e.printStackTrace()
                }
                return false
            }
        })
    }

    private fun snapToEdge() {
        try {
            val screenWidth = Resources.getSystem().displayMetrics.widthPixels
            val currentX = layoutParams?.x ?: 0
            val midPoint = screenWidth / 2
            val targetX = if (currentX < midPoint) 20 else screenWidth - (floatView?.width ?: 140) - 20

            layoutParams?.let { params ->
                val animator = ValueAnimator.ofInt(params.x, targetX).apply {
                    duration = 250
                    addUpdateListener { animation ->
                        try {
                            params.x = animation.animatedValue as Int
                            windowManager?.updateViewLayout(floatView, params)
                        } catch (e: Exception) {
                            e.printStackTrace()
                        }
                    }
                }
                animator.start()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun startPulseAnimation() {
        try {
            pulseAnimator = ValueAnimator.ofFloat(0.9f, 1.0f).apply {
                duration = 1200
                repeatMode = ValueAnimator.REVERSE
                repeatCount = ValueAnimator.INFINITE
                addUpdateListener { animation ->
                    try {
                        val scale = animation.animatedValue as Float
                        floatView?.scaleX = scale
                        floatView?.scaleY = scale
                    } catch (e: Exception) {
                        e.printStackTrace()
                    }
                }
                start()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun toggleBottomSheet() {
        try {
            if (isExpanded) {
                hideBottomSheet()
            } else {
                showBottomSheet()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun showBottomSheet() {
        if (bottomSheetView != null) return
        try {
            val density = Resources.getSystem().displayMetrics.density
            val screenHeight = Resources.getSystem().displayMetrics.heightPixels
            val sheetHeight = (screenHeight * 0.55).toInt()

            bottomSheetView = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadii = floatArrayOf(24f * density, 24f * density, 24f * density, 24f * density, 0f, 0f, 0f, 0f)
                    setColor(Color.parseColor("#EE0A0D14"))
                    setStroke(2, Color.parseColor("#00F0FF"))
                }
                setPadding((16 * density).toInt(), (16 * density).toInt(), (16 * density).toInt(), (16 * density).toInt())
            }

            val titleView = TextView(this).apply {
                text = "VORTEX ASSISTANT"
                setTextColor(Color.parseColor("#00F0FF"))
                textSize = 16f
                setTypeface(null, android.graphics.Typeface.BOLD)
            }
            bottomSheetView?.addView(titleView)

            val statusView = TextView(this).apply {
                text = "Listening for context..."
                setTextColor(Color.parseColor("#A0AEC0"))
                textSize = 14f
                setPadding(0, (8 * density).toInt(), 0, (8 * density).toInt())
            }
            bottomSheetView?.addView(statusView)

            waveformCanvasView = WaveformCanvasView(this).apply {
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    (60 * density).toInt()
                )
            }
            bottomSheetView?.addView(waveformCanvasView)

            streamingResponseView = TextView(this).apply {
                text = "Analyzing screen context and preparing neural inference..."
                setTextColor(Color.WHITE)
                textSize = 13f
                setPadding(0, (8 * density).toInt(), 0, (12 * density).toInt())
                maxLines = 6
            }
            bottomSheetView?.addView(streamingResponseView)

            val actionsLayout = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            }

            val readScreenBtn = TextView(this).apply {
                text = "Read Screen"
                setTextColor(Color.WHITE)
                setBackgroundColor(Color.parseColor("#2200F0FF"))
                setPadding((12 * density).toInt(), (8 * density).toInt(), (12 * density).toInt(), (8 * density).toInt())
                setOnClickListener {
                    triggerStreamingSimulation()
                }
            }
            actionsLayout.addView(readScreenBtn)

            val closeBtn = TextView(this).apply {
                text = "Dismiss"
                setTextColor(Color.parseColor("#FF5C5C"))
                setBackgroundColor(Color.parseColor("#22FF5C5C"))
                setPadding((12 * density).toInt(), (8 * density).toInt(), (12 * density).toInt(), (8 * density).toInt())
                setOnClickListener {
                    hideBottomSheet()
                }
            }
            val closeParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                marginStart = (12 * density).toInt()
            }
            actionsLayout.addView(closeBtn, closeParams)

            bottomSheetView?.addView(actionsLayout)

            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                WindowManager.LayoutParams.TYPE_PHONE
            }

            bottomSheetParams = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                sheetHeight,
                type,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            }

            windowManager?.addView(bottomSheetView, bottomSheetParams)
            isExpanded = true
            waveformCanvasView?.startAnimation()
            triggerStreamingSimulation()
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun triggerStreamingSimulation() {
        try {
            streamingRunnable?.let { handler.removeCallbacks(it) }
            val sampleText = "VORTEX v5.0 Active Engine Connected. Processing current view hierarchy, optimizing memory constraints for Redmi Note 9 Pro, and initializing local Qwen-1.5B neural stream execution..."
            var currentIndex = 0
            streamingResponseView?.text = ""

            streamingRunnable = object : Runnable {
                override fun run() {
                    try {
                        if (currentIndex <= sampleText.length) {
                            streamingResponseView?.text = sampleText.substring(0, currentIndex)
                            currentIndex += 3
                            handler.postDelayed(this, 40)
                        }
                    } catch (e: Exception) {
                        e.printStackTrace()
                    }
                }
            }
            streamingRunnable?.let { handler.post(it) }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun hideBottomSheet() {
        try {
            streamingRunnable?.let { handler.removeCallbacks(it) }
            waveformCanvasView?.stopAnimation()
            if (bottomSheetView != null) {
                windowManager?.removeView(bottomSheetView)
                bottomSheetView = null
                bottomSheetParams = null
                waveformCanvasView = null
                streamingResponseView = null
            }
            isExpanded = false
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            pulseAnimator?.cancel()
            hideBottomSheet()
            if (floatView != null) {
                windowManager?.removeView(floatView)
                floatView = null
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private inner class WaveformCanvasView(context: android.content.Context) : View(context) {
        private val paint = Paint().apply {
            color = Color.parseColor("#00F0FF")
            strokeWidth = 4f
            style = Paint.Style.STROKE
            isAntiAlias = true
        }
        private val path = Path()
        private val random = Random()
        private val waveAmplitudes = FloatArray(16) { 0.2f }
        private var isAnimating = false
        private val animRunnable = object : Runnable {
            override fun run() {
                try {
                    if (isAnimating) {
                        for (i in waveAmplitudes.indices) {
                            waveAmplitudes[i] = 0.1f + random.nextFloat() * 0.8f
                        }
                        invalidate()
                        handler.postDelayed(this, 60)
                    }
                } catch (e: Exception) {
                    e.printStackTrace()
                }
            }
        }

        fun startAnimation() {
            isAnimating = true
            handler.post(animRunnable)
        }

        fun stopAnimation() {
            isAnimating = false
            handler.removeCallbacks(animRunnable)
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            try {
                path.reset()
                val w = width.toFloat()
                val h = height.toFloat()
                val centerY = h / 2f
                val step = w / (waveAmplitudes.size - 1)

                path.moveTo(0f, centerY)
                for (i in waveAmplitudes.indices) {
                    val x = i * step
                    val y = centerY + (waveAmplitudes[i] * (h * 0.4f) * if (i % 2 == 0) 1f else -1f)
                    if (i == 0) {
                        path.moveTo(x, y)
                    } else {
                        path.lineTo(x, y)
                    }
                }
                canvas.drawPath(path, paint)
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }
}
