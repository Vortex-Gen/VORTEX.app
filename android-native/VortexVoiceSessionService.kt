package com.vortex.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.view.View
import android.view.WindowManager
import android.graphics.PixelFormat
import android.view.Gravity
import android.widget.FrameLayout
import android.view.LayoutInflater
import android.widget.TextView
import android.widget.LinearLayout
import android.media.AudioRecord
import android.media.AudioFormat
import android.media.MediaRecorder
import kotlinx.coroutines.*
import java.io.File
import okhttp3.*
import org.json.JSONObject
import java.io.IOException

class VortexVoiceSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession {
        return VortexVoiceSession(this)
    }
}

class VortexVoiceSession(context: Context) : VoiceInteractionSession(context), CoroutineScope {
    private val job = SupervisorJob()
    override val coroutineContext = Dispatchers.Main + job

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var isSessionActive = false
    private var audioRecord: AudioRecord? = null
    private var isRecording = false
    private val client = OkHttpClient()

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        if (isSessionActive) return
        isSessionActive = true

        windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        showGeminiGlassOverlay()
        startAudioListeningLoop()
    }

    private fun showGeminiGlassOverlay() {
        try {
            val layoutParams = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.BOTTOM
            }

            val inflater = LayoutInflater.from(context)
            val container = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                setBackgroundColor(0xEB0A0D14.toInt())
                setPadding(48, 64, 48, 64)
            }

            val titleView = TextView(context).apply {
                text = "VORTEX v5.0 AI ASSISTANT"
                setTextColor(0xFF38BDF8.toInt())
                textSize = 14f
                setTypeface(null, android.graphics.Typeface.BOLD)
            }

            val statusView = TextView(context).apply {
                text = "Listening for voice command..."
                setTextColor(0xFF94A3B8.toInt())
                textSize = 16f
                setPadding(0, 16, 0, 32)
            }

            val actionRow = LinearLayout(context).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.END
            }

            val closeButton = TextView(context).apply {
                text = "DISMISS"
                setTextColor(0xFFEF4444.toInt())
                textSize = 14f
                setPadding(24, 12, 24, 12)
                setOnClickListener {
                    hideOverlay()
                    finish()
                }
            }

            actionRow.addView(closeButton)
            container.addView(titleView)
            container.addView(statusView)
            container.addView(actionRow)

            overlayView = container
            windowManager?.addView(overlayView, layoutParams)
        } catch (e: Exception) {
            val fallbackIntent = Intent(context, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            context.startActivity(fallbackIntent)
        }
    }

    private fun startAudioListeningLoop() {
        launch(Dispatchers.IO) {
            try {
                val sampleRate = 16000
                val channelConfig = AudioFormat.CHANNEL_IN_MONO
                val audioFormat = AudioFormat.ENCODING_PCM_16BIT
                val bufferSize = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioFormat) * 2

                audioRecord = AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    sampleRate,
                    channelConfig,
                    audioFormat,
                    bufferSize
                )

                if (audioRecord?.state == AudioRecord.STATE_INITIALIZED) {
                    audioRecord?.startRecording()
                    isRecording = true
                    val data = ByteArray(bufferSize)
                    while (isRecording) {
                        val readSize = audioRecord?.read(data, 0, bufferSize) ?: 0
                        if (readSize > 0) {
                            delay(100)
                        }
                    }
                }
            } catch (e: Exception) {
            }
        }
    }

    private fun hideOverlay() {
        try {
            isRecording = false
            audioRecord?.stop()
            audioRecord?.release()
            audioRecord = null

            if (overlayView != null) {
                windowManager?.removeView(overlayView)
                overlayView = null
            }
        } catch (e: Exception) {
        }
    }

    override fun onHide() {
        super.onHide()
        hideOverlay()
        isSessionActive = false
        job.cancelChildren()
    }

    override fun onDestroy() {
        super.onDestroy()
        hideOverlay()
        job.cancel()
    }
}
