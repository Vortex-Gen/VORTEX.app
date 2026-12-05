package com.vortex.app

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import java.util.Locale
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.math.sqrt

class VortexVoiceEngine(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VortexVoiceEngine"

    @ReactMethod
    fun startVoiceLoop(wakewordDir: String, sttDir: String) {
        Companion.startZeroBeepLoop(reactContext, wakewordDir, sttDir)
    }

    @ReactMethod
    fun startVoiceEngine(config: ReadableMap) {
        val wakewordDir = config.getString("wakewordDir") ?: ""
        val sttDir = config.getString("sttDir") ?: ""
        Companion.startZeroBeepLoop(reactContext, wakewordDir, sttDir)
    }

    @ReactMethod
    fun playPcmChunk(base64: String) {
        Companion.playPcm(base64, 24000)
    }

    @ReactMethod
    fun playPcmChunkWithRate(base64: String, sampleRate: Int) {
        Companion.playPcm(base64, if (sampleRate > 0) sampleRate else 24000)
    }

    @ReactMethod
    fun getVoiceEngineStatus(promise: Promise) {
        val map = Arguments.createMap().apply {
            putBoolean("isListening", isListening)
            putBoolean("kwsReady", sherpaKwsInstance != null)
            putBoolean("sttReady", sherpaSttInstance != null)
            putBoolean("ttsReady", sherpaTtsInstance != null)
        }
        promise.resolve(map)
    }

    @ReactMethod
    fun flushAudioTrack() {
        Companion.flushPcm()
    }

    @ReactMethod
    fun stopVoiceLoop() {
        Companion.stopZeroBeepLoop()
    }

    @ReactMethod
    fun enterCommandMode() {
        Companion.enterCommandCapture(reactContext)
    }

    @ReactMethod
    fun setLiveStreamingMode(enabled: Boolean, wakewordDir: String, sttDir: String) {
        Companion.setLivePcmStreaming(reactContext, enabled, wakewordDir, sttDir)
    }

    @ReactMethod
    fun synthesizeOffline(text: String, outputPath: String, promise: Promise) {
        scope.launch {
            val path = synthesizeWavOffline(reactContext, text, outputPath)
            if (path.isNotEmpty()) {
                promise.resolve(path)
            } else {
                promise.reject("TTS_ERR", "Failed to synthesize offline")
            }
        }
    }

    companion object {
        private fun instantiateSherpa(cls: Class<*>, cfgCls: Class<*>, cfg: Any): Any? {
            return try {
                cls.getConstructor(cfgCls).newInstance(cfg)
            } catch (_: NoSuchMethodException) {
                try {
                    cls.getConstructor(android.content.res.AssetManager::class.java, cfgCls).newInstance(null, cfg)
                } catch (_: Exception) {
                    null
                }
            } catch (_: Exception) {
                null
            }
        }

        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        private var captureJob: Job? = null
        private var audioRecord: AudioRecord? = null
        @Volatile private var isListening = false
        @Volatile private var isCommandCaptureMode = false
        @Volatile private var isLivePcmStreaming = false

        fun setLivePcmStreaming(
            reactContext: ReactApplicationContext,
            enabled: Boolean,
            wakewordDir: String = "",
            sttDir: String = ""
        ) {
            isLivePcmStreaming = enabled
            if (enabled && !isListening) {
                startZeroBeepLoop(reactContext, wakewordDir, sttDir)
            }
        }
        @Volatile private var lastTriggerMs = 0L

        private var sherpaKwsInstance: Any? = null
        private var sherpaKwsStream: Any? = null
        private var sherpaSttInstance: Any? = null
        private var sherpaSttStream: Any? = null
        private var sherpaTtsInstance: Any? = null
        private var audioTrack: AudioTrack? = null
        private var systemTts: TextToSpeech? = null
        private var systemTtsInitDeferred: CompletableDeferred<Boolean>? = null

        fun initSystemTts(context: Context) {
            if (systemTts != null) {
                if (systemTtsInitDeferred == null || systemTtsInitDeferred?.isCompleted == true) return
                return
            }
            systemTtsInitDeferred = CompletableDeferred()
            systemTts = TextToSpeech(context.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    systemTts?.language = Locale.US
                    systemTts?.setSpeechRate(1.04f)
                    systemTtsInitDeferred?.complete(true)
                } else {
                    systemTtsInitDeferred?.complete(false)
                }
            }
        }

        fun flushPcm() {
            try {
                audioTrack?.flush()
            } catch (_: Exception) {
            }
        }

        private var currentTrackRate = 24000

        private fun readProp(target: Any, name: String): Any? {
            return try {
                target.javaClass.getField(name).get(target)
            } catch (_: Exception) {
                try {
                    val getter = "get" + name.replaceFirstChar { it.uppercase() }
                    target.javaClass.getMethod(getter).invoke(target)
                } catch (_: Exception) {
                    null
                }
            }
        }

        private fun writeProp(target: Any, name: String, value: Any) {
            try {
                target.javaClass.getField(name).set(target, value)
            } catch (_: Exception) {
                try {
                    val setter = "set" + name.replaceFirstChar { it.uppercase() }
                    val method = target.javaClass.methods.firstOrNull {
                        it.name == setter && it.parameterTypes.size == 1
                    }
                    method?.invoke(target, value)
                } catch (e: Exception) {
                    android.util.Log.w("VortexVoiceEngine", "Reflection write failed for $name: ${e.message}")
                }
            }
        }

        fun playPcm(base64: String, rate: Int = 24000) {
            try {
                val data = android.util.Base64.decode(base64, android.util.Base64.DEFAULT)
                if (audioTrack == null || currentTrackRate != rate) {
                    try {
                        audioTrack?.stop()
                        audioTrack?.release()
                    } catch (_: Exception) {}
                    currentTrackRate = rate
                    val minBuf = AudioTrack.getMinBufferSize(
                        rate,
                        AudioFormat.CHANNEL_OUT_MONO,
                        AudioFormat.ENCODING_PCM_16BIT
                    )
                    audioTrack = AudioTrack(
                        AudioManager.STREAM_MUSIC,
                        rate,
                        AudioFormat.CHANNEL_OUT_MONO,
                        AudioFormat.ENCODING_PCM_16BIT,
                        minBuf.coerceAtLeast(4800),
                        AudioTrack.MODE_STREAM
                    )
                    audioTrack?.play()
                }
                audioTrack?.write(data, 0, data.size)
            } catch (_: Exception) {
            }
        }

        private fun scanDirForFile(dir: File, pattern: String, preferInt8: Boolean = true): String {
            if (!dir.exists() || !dir.isDirectory) return ""
            val list = dir.listFiles() ?: return ""
            if (preferInt8) {
                for (f in list) {
                    if (f.name.contains(pattern) && f.name.contains("int8") && f.name.endsWith(".onnx")) {
                        return f.absolutePath
                    }
                }
            }
            for (f in list) {
                if (f.name.contains(pattern) && f.name.endsWith(".onnx")) {
                    return f.absolutePath
                }
            }
            for (f in list) {
                if (f.name.contains(pattern) && f.name.endsWith(".txt")) {
                    return f.absolutePath
                }
            }
            return ""
        }

        private fun scanFileExact(dir: File, name: String): String {
            if (!dir.exists() || !dir.isDirectory) return ""
            val target = File(dir, name)
            if (target.exists()) return target.absolutePath
            val list = dir.listFiles() ?: return ""
            for (f in list) {
                if (f.name.equals(name, ignoreCase = true)) return f.absolutePath
            }
            return ""
        }

        private fun initSherpaReflection(wakewordDir: String, sttDir: String) {
            try {
                val kwsConfigCls = Class.forName("com.k2fsa.sherpa.onnx.KeywordSpotterConfig")
                val kwsCls = Class.forName("com.k2fsa.sherpa.onnx.KeywordSpotter")
                val kwsDirFile = File(wakewordDir)
                if (kwsDirFile.exists() && kwsDirFile.isDirectory) {
                    val cfg = kwsConfigCls.getDeclaredConstructor().newInstance()
                    val modelCfg = readProp(cfg, "modelConfig")
                    val enc = scanDirForFile(kwsDirFile, "encoder")
                    val dec = scanDirForFile(kwsDirFile, "decoder")
                    val joi = scanDirForFile(kwsDirFile, "joiner")
                    val tok = scanDirForFile(kwsDirFile, "tokens")
                    val kwFile = scanDirForFile(kwsDirFile, "keywords")

                    val modelCfg = readProp(cfg, "modelConfig")
                    val transducer = modelCfg?.let { readProp(it, "transducer") }
                    if (transducer != null) {
                        if (enc.isNotEmpty()) writeProp(transducer, "encoder", enc)
                        if (dec.isNotEmpty()) writeProp(transducer, "decoder", dec)
                        if (joi.isNotEmpty()) writeProp(transducer, "joiner", joi)
                    }
                    if (modelCfg != null && tok.isNotEmpty()) writeProp(modelCfg, "tokens", tok)
                    if (kwFile.isNotEmpty()) writeProp(cfg, "keywordsFile", kwFile)
                    writeProp(cfg, "maxActivePaths", 4)
                    
                    sherpaKwsInstance = instantiateSherpa(kwsCls, kwsConfigCls, cfg)
                    if (sherpaKwsInstance != null) {
                        sherpaKwsStream = kwsCls.getMethod("createStream").invoke(sherpaKwsInstance)
                    }
                }
            } catch (_: Exception) {
                sherpaKwsInstance = null
                sherpaKwsStream = null
            }

            try {
                val sttConfigCls = Class.forName("com.k2fsa.sherpa.onnx.OnlineRecognizerConfig")
                val sttCls = Class.forName("com.k2fsa.sherpa.onnx.OnlineRecognizer")
                val sttDirFile = File(sttDir)
                if (sttDirFile.exists() && sttDirFile.isDirectory) {
                    val cfg = sttConfigCls.getDeclaredConstructor().newInstance()
                    val modelCfg = readProp(cfg, "modelConfig")
                    val enc = scanDirForFile(sttDirFile, "encoder")
                    val dec = scanDirForFile(sttDirFile, "decoder")
                    val joi = scanDirForFile(sttDirFile, "joiner")
                    val tok = scanDirForFile(sttDirFile, "tokens")

                    readProp(modelCfg, "transducer").let { t ->
                        if (enc.isNotEmpty()) writeProp(t, "encoder", enc)
                        if (dec.isNotEmpty()) writeProp(t, "decoder", dec)
                        if (joi.isNotEmpty()) writeProp(t, "joiner", joi)
                    }
                    if (tok.isNotEmpty()) writeProp(modelCfg, "tokens", tok)
                    
                    sherpaSttInstance = instantiateSherpa(sttCls, sttConfigCls, cfg)
                    if (sherpaSttInstance != null) {
                        sherpaSttStream = sttCls.getMethod("createStream").invoke(sherpaSttInstance)
                    }
                }
            } catch (_: Exception) {
                sherpaSttInstance = null
                sherpaSttStream = null
            }
            
            try {
                val ttsDir = File(wakewordDir).parentFile?.let { File(it, "tts") } ?: File(sttDir).parentFile?.let { File(it, "tts") }
                if (ttsDir?.exists() == true) {
                    val ttsConfigCls = Class.forName("com.k2fsa.sherpa.onnx.OfflineTtsConfig")
                    val ttsCls = Class.forName("com.k2fsa.sherpa.onnx.OfflineTts")
                    val cfg = ttsConfigCls.getDeclaredConstructor().newInstance()
                    val modelField = cfg.javaClass.getField("model")
                    val modelObj = modelField.get(cfg)
                    val vits = readProp(modelObj, "vits")
                    val modelFile = scanDirForFile(ttsDir, "lessac").ifEmpty { scanDirForFile(ttsDir, ".onnx", false) }
                    val tokensFile = scanDirForFile(ttsDir, "tokens")
                    val espeakDir = File(ttsDir, "espeak-ng-data")

                    if (modelFile.isNotEmpty()) writeProp(vits, "model", modelFile)
                    if (tokensFile.isNotEmpty()) writeProp(vits, "tokens", tokensFile)
                    if (espeakDir.exists()) writeProp(vits, "dataDir", espeakDir.absolutePath)

                    sherpaTtsInstance = instantiateSherpa(ttsCls, ttsConfigCls, cfg)
                }
            } catch (_: Exception) {
                sherpaTtsInstance = null
            }
        }

        @SuppressLint("MissingPermission")
        fun startZeroBeepLoop(
            reactContext: ReactApplicationContext,
            wakewordDir: String,
            sttDir: String
        ) {
            if (isListening) return
            initSystemTts(reactContext)
            initSherpaReflection(wakewordDir, sttDir)

            val sampleRate = 16000
            val minBuf = AudioRecord.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(3200)

            try {
                audioRecord = AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    minBuf * 2
                )
                if (audioRecord?.state != AudioRecord.STATE_INITIALIZED) {
                    audioRecord?.release()
                    audioRecord = null
                    return
                }
                audioRecord?.startRecording()
                isListening = true
            } catch (_: Exception) {
                isListening = false
                return
            }

            captureJob = scope.launch {
                val shortBuf = ShortArray(1600)
                val floatBuf = FloatArray(1600)
                var speechFrames = 0
                var silenceFrames = 0

                while (isActive && isListening) {
                    val readCount = audioRecord?.read(shortBuf, 0, shortBuf.size) ?: -1
                    if (readCount <= 0) continue

                    var sumSq = 0.0
                    for (i in 0 until readCount) {
                        val s = shortBuf[i].toDouble()
                        sumSq += s * s
                        floatBuf[i] = (shortBuf[i] / 32768.0f)
                    }
                    val rms = sqrt(sumSq / readCount)

                    if (isLivePcmStreaming) {
                        val pcmBytes = ByteArray(readCount * 2)
                        for (i in 0 until readCount) {
                            val v = shortBuf[i].toInt()
                            pcmBytes[i * 2] = (v and 0xFF).toByte()
                            pcmBytes[i * 2 + 1] = ((v shr 8) and 0xFF).toByte()
                        }
                        val b64 = android.util.Base64.encodeToString(pcmBytes, android.util.Base64.NO_WRAP)
                        emitEvent(reactContext, "onLivePcmChunk", b64, rms)
                        continue
                    }

                    if (!isCommandCaptureMode) {
                        val wakewordMatched = feedSherpaKws(floatBuf, readCount)
                        val now = System.currentTimeMillis()
                        if (wakewordMatched && (now - lastTriggerMs) > 2500L) {
                            lastTriggerMs = now
                            isCommandCaptureMode = true
                            speechFrames = 0
                            silenceFrames = 0
                            emitEvent(reactContext, "onWakewordDetected", "HEY_VORTEX", rms)
                            VortexFloatingService.openOverlayFromWakeword(reactContext)
                        }
                    } else {
                        val partialText = feedSherpaStt(floatBuf, readCount)
                        if (partialText.isNotBlank()) {
                            emitEvent(reactContext, "onSpeechPartial", partialText, rms)
                        }
                        if (rms > 420.0) {
                            speechFrames++
                            silenceFrames = 0
                        } else {
                            silenceFrames++
                        }
                        if ((speechFrames >= 4 && silenceFrames >= 14) || silenceFrames >= 45) {
                            val finalTranscript = finalizeSherpaStt().ifBlank { partialText }
                            isCommandCaptureMode = false
                            speechFrames = 0
                            silenceFrames = 0
                            emitEvent(reactContext, "onSpeechFinal", finalTranscript, rms)
                        }
                    }
                }
            }
        }

        fun enterCommandCapture(reactContext: ReactApplicationContext? = null) {
            if (!isListening || sherpaSttInstance == null) {
                if (reactContext != null) {
                    emitEvent(reactContext, "onVoiceError", "SHERPA_STT_UNAVAILABLE", 0.0)
                }
                return
            }
            isCommandCaptureMode = true
        }

        private fun feedSherpaKws(samples: FloatArray, count: Int): Boolean {
            val kws = sherpaKwsInstance ?: return false
            val stream = sherpaKwsStream ?: return false
            return try {
                val sliced = if (count == samples.size) samples else samples.copyOf(count)
                stream.javaClass.getMethod("acceptWaveform", FloatArray::class.java, Int::class.javaPrimitiveType)
                    .invoke(stream, sliced, 16000)
                val isReady = kws.javaClass.getMethod("isReady", stream.javaClass)
                    .invoke(kws, stream) as Boolean
                if (isReady) {
                    kws.javaClass.getMethod("decode", stream.javaClass).invoke(kws, stream)
                }
                val resultObj = kws.javaClass.getMethod("getResult", stream.javaClass).invoke(kws, stream)
                val keyword = resultObj?.javaClass?.getMethod("getKeyword")?.invoke(resultObj) as? String ?: ""
                if (keyword.isNotBlank()) {
                    kws.javaClass.getMethod("reset", stream.javaClass).invoke(kws, stream)
                    true
                } else {
                    false
                }
            } catch (_: Exception) {
                false
            }
        }

        private fun feedSherpaStt(samples: FloatArray, count: Int): String {
            val stt = sherpaSttInstance ?: return ""
            val stream = sherpaSttStream ?: return ""
            return try {
                val sliced = if (count == samples.size) samples else samples.copyOf(count)
                stream.javaClass.getMethod("acceptWaveform", FloatArray::class.java, Int::class.javaPrimitiveType)
                    .invoke(stream, sliced, 16000)
                while (stt.javaClass.getMethod("isReady", stream.javaClass).invoke(stt, stream) as Boolean) {
                    stt.javaClass.getMethod("decode", stream.javaClass).invoke(stt, stream)
                }
                val res = stt.javaClass.getMethod("getResult", stream.javaClass).invoke(stt, stream)
                res?.javaClass?.getMethod("getText")?.invoke(res) as? String ?: ""
            } catch (_: Exception) {
                ""
            }
        }

        private fun finalizeSherpaStt(): String {
            val stt = sherpaSttInstance ?: return ""
            val stream = sherpaSttStream ?: return ""
            return try {
                val res = stt.javaClass.getMethod("getResult", stream.javaClass).invoke(stt, stream)
                val text = res?.javaClass?.getMethod("getText")?.invoke(res) as? String ?: ""
                stt.javaClass.getMethod("reset", stream.javaClass).invoke(stt, stream)
                text
            } catch (_: Exception) {
                ""
            }
        }

        suspend fun synthesizeWavOffline(context: Context, text: String, outputPath: String): String {
            val outFile = File(outputPath)
            outFile.parentFile?.mkdirs()

            if (sherpaTtsInstance != null) {
                try {
                    val generateMethod = sherpaTtsInstance!!.javaClass.getMethod("generate", String::class.java, Int::class.javaPrimitiveType, Float::class.javaPrimitiveType)
                    val ttsRes = generateMethod.invoke(sherpaTtsInstance, text, 0, 1.0f)
                    val samples = ttsRes?.javaClass?.getField("samples")?.get(ttsRes) as? FloatArray
                    if (samples != null && samples.isNotEmpty()) {
                        val pcm = ShortArray(samples.size)
                        for (i in samples.indices) pcm[i] = (samples[i] * 32767).toInt().toShort()
                        
                        val raf = java.io.RandomAccessFile(outFile, "rw")
                        raf.setLength(0)
                        raf.writeBytes("RIFF")
                        raf.writeInt(Integer.reverseBytes(36 + pcm.size * 2))
                        raf.writeBytes("WAVE")
                        raf.writeBytes("fmt ")
                        raf.writeInt(Integer.reverseBytes(16))
                        raf.writeShort(java.lang.Short.reverseBytes(1).toInt())
                        raf.writeShort(java.lang.Short.reverseBytes(1).toInt())
                        raf.writeInt(Integer.reverseBytes(16000))
                        raf.writeInt(Integer.reverseBytes(16000 * 2))
                        raf.writeShort(java.lang.Short.reverseBytes(2).toInt())
                        raf.writeShort(java.lang.Short.reverseBytes(16).toInt())
                        raf.writeBytes("data")
                        raf.writeInt(Integer.reverseBytes(pcm.size * 2))
                        for (s in pcm) raf.writeShort(java.lang.Short.reverseBytes(s).toInt())
                        raf.close()
                        if (outFile.exists() && outFile.length() > 44L) return outFile.absolutePath
                    }
                } catch (_: Exception) {}
            }

            initSystemTts(context)
            try {
                systemTtsInitDeferred?.await()
            } catch (_: Exception) {}

            if (systemTts == null) return ""

            return suspendCancellableCoroutine { cont ->
                val utteranceId = UUID.randomUUID().toString()
                systemTts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(id: String?) {}
                    override fun onDone(id: String?) {
                        if (id == utteranceId && cont.isActive) {
                            cont.resume(if (outFile.exists() && outFile.length() > 44L) outFile.absolutePath else "")
                        }
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onError(id: String?) {
                        if (id == utteranceId && cont.isActive) cont.resume("")
                    }
                })
                val params = Bundle()
                params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId)
                val res = systemTts?.synthesizeToFile(text, params, outFile, utteranceId)
                if (res != TextToSpeech.SUCCESS && cont.isActive) {
                    cont.resume("")
                }
            }
        }

        fun stopZeroBeepLoop() {
            isListening = false
            isCommandCaptureMode = false
            captureJob?.cancel()
            captureJob = null
            try {
                audioRecord?.stop()
                audioRecord?.release()
            } catch (_: Exception) {
            }
            audioRecord = null
        }

        private fun emitEvent(reactContext: ReactApplicationContext, eventName: String, text: String, rms: Double) {
            try {
                if (reactContext.hasActiveReactInstance()) {
                    val map = Arguments.createMap()
                    map.putString("text", text)
                    map.putDouble("rms", rms)
                    map.putDouble("timestamp", System.currentTimeMillis().toDouble())
                    reactContext
                        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit(eventName, map)
                }
            } catch (_: Exception) {
            }
        }
    }
}
