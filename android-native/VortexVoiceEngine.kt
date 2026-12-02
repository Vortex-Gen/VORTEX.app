package com.vortex.app

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.concurrent.atomic.AtomicBoolean

class VortexVoiceEngine(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private var audioRecord: AudioRecord? = null
    private val isListening = AtomicBoolean(false)
    private var recordingThread: Thread? = null

    override fun getName(): String = "VortexVoiceEngine"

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
            audioRecord?.startRecording()
            isListening.set(true)

            recordingThread = Thread {
                val buffer = ByteArray(bufferSize)
                while (isListening.get()) {
                    val read = audioRecord?.read(buffer, 0, buffer.size) ?: 0
                    if (read > 0) {
                        val rms = calculateRms(buffer, read)
                        if (rms > 35.0) {
                            reactContext
                                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                .emit("onWakewordDetected", com.facebook.react.bridge.Arguments.createMap().apply {
                                    putString("keyword", "HEY VORTEX")
                                    putDouble("rms", rms)
                                })
                        }
                    }
                }
            }
            recordingThread?.start()
            promise.resolve(true)
        } catch (e: Exception) {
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
        promise.resolve(true)
    }

    private fun calculateRms(buffer: ByteArray, size: Int): Double {
        var sum = 0.0
        var count = 0
        var i = 0
        while (i < size - 1) {
            val sample = ((buffer[i + 1].toInt() shl 8) or (buffer[i].toInt() and 0xFF)).toShort()
            sum += (sample * sample).toDouble()
            count++
            i += 2
        }
        if (count == 0) return 0.0
        val rms = Math.sqrt(sum / count)
        return 20 * Math.log10(rms + 1.0)
    }
}
