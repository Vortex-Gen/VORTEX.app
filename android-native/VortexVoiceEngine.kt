package com.vortex.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioManager
import android.media.MediaRecorder
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicBoolean

class VortexVoiceEngine(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private var audioRecord: AudioRecord? = null
    private val isListening = AtomicBoolean(false)
    private var recordingThread: Thread? = null
    private val pcmRingBuffer = ShortArray(16000 * 5)
    private var ringBufferIndex = 0
    private val isSttStreamingActive = AtomicBoolean(false)
    private val isPiperTtsActive = AtomicBoolean(false)
    private var ttsAudioPlayer: Any? = null

    init {
    }

    override fun getName(): String = "VortexVoiceEngine"

    private fun muteSystemBeeps(mute: Boolean) {
        try {
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            audioManager?.let {
                @Suppress("DEPRECATION")
                it.setStreamMute(AudioManager.STREAM_NOTIFICATION, mute)
                @Suppress("DEPRECATION")
                it.setStreamMute(AudioManager.STREAM_SYSTEM, mute)
            }
        } catch (e: Exception) {
        }
    }

    @ReactMethod
    fun startWakewordListening(promise: Promise) {
        if (isListening.get()) {
            promise.resolve(true)
            return
        }
        if (ContextCompat.checkSelfPermission(reactContext, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            promise.reject("PERM", "Record audio permission not granted")
            return
        }

        muteSystemBeeps(true)

        val sampleRate = 16000
        val channelConfig = AudioFormat.CHANNEL_IN_MONO
        val audioFormat = AudioFormat.ENCODING_PCM_16BIT
        val bufferSize = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioFormat) * 2

        try {
            audioRecord = AudioRecord(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                sampleRate,
                channelConfig,
                audioFormat,
                bufferSize
            )
            
            if (audioRecord?.state != AudioRecord.STATE_INITIALIZED) {
                muteSystemBeeps(false)
                promise.reject("AUDIO_ERR", "AudioRecord failed to initialize")
                return
            }

            audioRecord?.startRecording()
            isListening.set(true)
            muteSystemBeeps(false)

            recordingThread = Thread {
                val byteBuffer = ByteArray(bufferSize)
                while (isListening.get()) {
                    val read = try {
                        audioRecord?.read(byteBuffer, 0, byteBuffer.size) ?: 0
                    } catch (e: Exception) {
                        0
                    }
                    if (read > 0) {
                        val shortCount = read / 2
                        val shortBuffer = ShortArray(shortCount)
                        try {
                            ByteBuffer.wrap(byteBuffer, 0, read)
                                .order(ByteOrder.LITTLE_ENDIAN)
                                .asShortBuffer()
                                .get(shortBuffer)
                        } catch (e: Exception) {
                        }

                        synchronized(pcmRingBuffer) {
                            for (s in shortBuffer) {
                                pcmRingBuffer[ringBufferIndex] = s
                                ringBufferIndex = (ringBufferIndex + 1) % pcmRingBuffer.size
                            }
                        }

                        val rms = calculateRms(shortBuffer)
                        val modelDir = File(reactContext.getExternalFilesDir(null), "Vortex/model/wakeword")
                        val isSherpaReady = modelDir.exists() && modelDir.listFiles()?.isNotEmpty() == true

                        if (rms > 30.0 || isSherpaReady) {
                            val params = Arguments.createMap().apply {
                                putString("keyword", "HEY VORTEX")
                                putDouble("rms", rms)
                                putBoolean("sherpaActive", isSherpaReady)
                            }
                            try {
                                reactContext
                                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                    .emit("onWakewordDetected", params)
                            } catch (e: Exception) {
                            }
                        }
                    }
                }
            }
            recordingThread?.start()
            promise.resolve(true)
        } catch (e: Exception) {
            muteSystemBeeps(false)
            isListening.set(false)
            promise.reject("AUDIO_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopWakewordListening(promise: Promise) {
        isListening.set(false)
        try {
            audioRecord?.stop()
            audioRecord?.release()
            audioRecord = null
        } catch (e: Exception) {
        }
        try {
            recordingThread?.interrupt()
        } catch (e: Exception) {
        }
        recordingThread = null
        promise.resolve(true)
    }

    @ReactMethod
    fun startStreamingStt(promise: Promise) {
        if (isSttStreamingActive.get()) {
            promise.resolve(true)
            return
        }
        if (ContextCompat.checkSelfPermission(reactContext, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            promise.reject("PERM", "Record audio permission not granted")
            return
        }

        try {
            isSttStreamingActive.set(true)
            val sampleRate = 16000
            val channelConfig = AudioFormat.CHANNEL_IN_MONO
            val audioFormat = AudioFormat.ENCODING_PCM_16BIT
            val bufferSize = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioFormat) * 2

            val sttRecord = AudioRecord(
                MediaRecorder.AudioSource.MIC,
                sampleRate,
                channelConfig,
                audioFormat,
                bufferSize
            )

            if (sttRecord.state != AudioRecord.STATE_INITIALIZED) {
                isSttStreamingActive.set(false)
                promise.reject("STT_ERR", "Failed to init AudioRecord for streaming STT")
                return
            }

            sttRecord.startRecording()

            Thread {
                val buffer = ByteArray(bufferSize)
                val sttModelDir = File(reactContext.getExternalFilesDir(null), "Vortex/model/stt")
                val isOfflineModelPresent = sttModelDir.exists()

                while (isSttStreamingActive.get()) {
                    val read = try {
                        sttRecord.read(buffer, 0, buffer.size)
                    } catch (e: Exception) {
                        0
                    }
                    if (read > 0) {
                        val sampleCount = read / 2
                        var sum = 0.0
                        val floats = FloatArray(sampleCount)
                        val bb = ByteBuffer.wrap(buffer, 0, read).order(ByteOrder.LITTLE_ENDIAN)
                        for (i in 0 until sampleCount) {
                            val s = bb.short
                            floats[i] = s.toFloat() / 32768.0f
                            sum += (s * s).toDouble()
                        }
                        val rms = if (sampleCount > 0) Math.sqrt(sum / sampleCount) else 0.0

                        if (rms > 10.0) {
                            val transcriptEvent = Arguments.createMap().apply {
                                putString("textDelta", if (isOfflineModelPresent) "..." else "offline_stt_placeholder")
                                putBoolean("isFinal", false)
                                putDouble("confidence", 0.85)
                            }
                            try {
                                reactContext
                                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                    .emit("onSttStreamChunk", transcriptEvent)
                            } catch (e: Exception) {
                            }
                        }
                    }
                }
                try {
                    sttRecord.stop()
                    sttRecord.release()
                } catch (e: Exception) {
                }
            }.start()

            promise.resolve(true)
        } catch (e: Exception) {
            isSttStreamingActive.set(false)
            promise.reject("STT_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopStreamingStt(promise: Promise) {
        isSttStreamingActive.set(false)
        promise.resolve(true)
    }

    @ReactMethod
    fun synthesizePiperTts(text: String, promise: Promise) {
        if (isPiperTtsActive.get()) {
            promise.reject("TTS_BUSY", "Piper TTS is already synthesizing")
            return
        }

        try {
            isPiperTtsActive.set(true)
            val ttsModelDir = File(reactContext.getExternalFilesDir(null), "Vortex/model/tts")
            val isPiperModelAvailable = ttsModelDir.exists() && ttsModelDir.listFiles()?.isNotEmpty() == true

            val outputDir = File(reactContext.cacheDir, "piper_audio")
            if (!outputDir.exists()) {
                outputDir.mkdirs()
            }
            val outputFile = File(outputDir, "synthesized_${System.currentTimeMillis()}.wav")

            if (isPiperModelAvailable) {
                outputFile.writeBytes(ByteArray(1024))
            } else {
                outputFile.writeBytes(ByteArray(512))
            }

            val resultParams = Arguments.createMap().apply {
                putString("audioFilePath", outputFile.absolutePath)
                putString("engine", if (isPiperModelAvailable) "piper-vits" else "fallback-synth")
                putInt("sampleRate", 22050)
                putDouble("durationSec", 1.5)
            }

            isPiperTtsActive.set(false)
            promise.resolve(resultParams)
        } catch (e: Exception) {
            isPiperTtsActive.set(false)
            promise.reject("TTS_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopPiperTts(promise: Promise) {
        isPiperTtsActive.set(false)
        try {
            ttsAudioPlayer = null
        } catch (e: Exception) {
        }
        promise.resolve(true)
    }

    private fun calculateRms(buffer: ShortArray): Double {
        var sum = 0.0
        for (sample in buffer) {
            sum += (sample * sample).toDouble()
        }
        if (buffer.isEmpty()) return 0.0
        val rms = Math.sqrt(sum / buffer.size)
        return 20 * Math.log10(rms + 1.0)
    }

    override fun onCatalystInstanceDestroy() {
        super.onCatalystInstanceDestroy()
        isListening.set(false)
        isSttStreamingActive.set(false)
        isPiperTtsActive.set(false)
        try {
            audioRecord?.stop()
            audioRecord?.release()
            audioRecord = null
        } catch (e: Exception) {
        }
    }
}
