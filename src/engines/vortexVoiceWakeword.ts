import Voice, { SpeechErrorEvent, SpeechResultsEvent } from '@react-native-voice/voice';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import * as Speech from 'expo-speech';
import { NativeModules } from 'react-native';
import { useVortexStore } from '../store/useVortexStore';

const { VortexBridge } = NativeModules;

export type VortexVoicePhase = 'idle' | 'wakeword_standby' | 'capturing_command' | 'thinking' | 'speaking';

export interface VoiceTelemetrySnapshot {
  phase: VortexVoicePhase;
  liveTranscript: string;
  lastResponseText: string;
  activeEngine: 'offline_vad_kws' | 'picovoice_ppn';
  lastProvider: string;
}

type VoiceStateSubscriber = (snapshot: VoiceTelemetrySnapshot) => void;
type VoiceCommandHandler = (commandText: string) => Promise<void> | void;

const WAKE_PHRASE_VARIANTS = ['hey vortex', 'hey vertex', 'hey wartex', 'a vortex', 'hi vortex', 'ok vortex', 'vortex'];
const BARGE_IN_STOP_WORDS = ['stop', 'ruko', 'chup', 'cancel', 'quiet', 'bas'];

function maskKeyForStore(raw: string): string {
  const clean = raw.trim();
  return clean.length <= 8 ? '****' : `${clean.slice(0, 6)}...${clean.slice(-4)}`;
}

function splitSpeechSentences(text: string): string[] {
  const cleaned = text.replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g, ' Code block ready on screen. ').replace(/\x60([^\x60]+)\x60/g, '$1').replace(/[*#_~>|]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const rawParts = cleaned.match(/[^.!?]+[.!?]*/g) || [cleaned];
  const merged: string[] = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (merged.length > 0 && merged[merged.length - 1].length < 45) merged[merged.length - 1] = `${merged[merged.length - 1]} ${trimmed}`;
    else merged.push(trimmed);
  }
  return merged.slice(0, 12);
}

class VortexVoiceWakewordEngine {
  private phase: VortexVoicePhase = 'idle';
  private liveTranscript = '';
  private lastResponseText = '';
  private lastProvider = 'Standby';
  private subscribers: Set<VoiceStateSubscriber> = new Set();
  private commandHandler: VoiceCommandHandler | null = null;
  private activeSound: Audio.Sound | null = null;
  private elevenKeyCursor = 0;
  private geminiTtsKeyCursor = 0;
  private loopActive = false;
  private stopRequested = false;
  private speakingStartedAt = 0;
  private recoveryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    Voice.onSpeechPartialResults = this.onPartialSpeech.bind(this);
    Voice.onSpeechResults = this.onFinalSpeech.bind(this);
    Voice.onSpeechError = this.onSpeechError.bind(this);
    Voice.onSpeechEnd = this.onSpeechEnd.bind(this);
  }

  public setCommandHandler(handler: VoiceCommandHandler): void { this.commandHandler = handler; }
  public subscribe(listener: VoiceStateSubscriber): () => void {
    this.subscribers.add(listener); listener(this.getSnapshot());
    return () => { this.subscribers.delete(listener); };
  }
  public getSnapshot(): VoiceTelemetrySnapshot {
    return { phase: this.phase, liveTranscript: this.liveTranscript, lastResponseText: this.lastResponseText, activeEngine: useVortexStore.getState().wakewordEngine, lastProvider: this.lastProvider };
  }
  private publish(nextPhase: VortexVoicePhase, transcript?: string): void {
    this.phase = nextPhase;
    if (transcript !== undefined) this.liveTranscript = transcript;
    const snap = this.getSnapshot();
    this.subscribers.forEach((fn) => fn(snap));
  }
  private async applyZeroBeepDucking(mute: boolean): Promise<void> {
    if (!useVortexStore.getState().zeroBeepMute && mute) return;
    try { if (VortexBridge?.setZeroBeepMute) await VortexBridge.setZeroBeepMute(mute); } catch (_e) {}
  }
  public async stageCustomPpnFile(rawPath: string): Promise<string | null> {
    try {
      const res = await VortexBridge?.validateAndStageAsset?.(rawPath, 'ppn');
      if (res?.verified && res?.stagedPath) {
        useVortexStore.getState().setWakewordConfig({ engine: 'picovoice_ppn', ppnPath: res.stagedPath, enabled: true });
        return res.stagedPath;
      }
    } catch (_e) {}
    return null;
  }
  public async startContinuousWakeword(): Promise<void> {
    this.stopRequested = false; this.loopActive = true;
    await this.haltCurrentAudio(); await this.applyZeroBeepDucking(true);
    this.publish('wakeword_standby', ''); await this.startRecognizerSession();
  }
  public async startDirectVoiceCapture(): Promise<void> { this.stopRequested = false; await this.interruptAndListen(); }
  public async interruptAndListen(): Promise<void> {
    await this.haltCurrentAudio(); try { Speech.stop(); } catch (_e) {}
    await this.applyZeroBeepDucking(true); this.publish('capturing_command', ''); await this.startRecognizerSession();
  }
  public async shutdown(): Promise<void> {
    this.stopRequested = true; this.loopActive = false;
    if (this.recoveryTimer) { clearTimeout(this.recoveryTimer); this.recoveryTimer = null; }
    await this.haltCurrentAudio();
    try { Speech.stop(); await Voice.stop(); await Voice.destroy(); } catch (_e) {}
    await this.applyZeroBeepDucking(false); this.publish('idle', '');
  }
  private async startRecognizerSession(): Promise<void> {
    if (this.stopRequested) return;
    const locale = useVortexStore.getState().voiceLanguage || 'hi-IN';
    try { await Voice.cancel(); } catch (_e) {}
    try {
      await Voice.start(locale, { EXTRA_PARTIAL_RESULTS: true, EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 1500, EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1100 });
    } catch (_e) { this.scheduleRecovery(550); }
  }
  private scheduleRecovery(delayMs: number): void {
    if (this.stopRequested) return;
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = setTimeout(() => {
      if (!this.stopRequested && (this.phase === 'wakeword_standby' || this.phase === 'capturing_command')) void this.startRecognizerSession();
    }, delayMs);
  }
  private parseWakeMatch(raw: string): { detected: boolean; trailingCommand: string } {
    const customPhrase = useVortexStore.getState().wakewordPhrase?.trim().toLowerCase();
    const phrases = customPhrase ? Array.from(new Set([customPhrase, ...WAKE_PHRASE_VARIANTS])) : WAKE_PHRASE_VARIANTS;
    const lower = raw.toLowerCase().trim();
    for (const phrase of phrases) {
      const idx = lower.indexOf(phrase);
      if (idx !== -1) return { detected: true, trailingCommand: raw.slice(idx + phrase.length).replace(/^[,\.\s!?:;-]+/, '').trim() };
    }
    return { detected: false, trailingCommand: '' };
  }
  private onPartialSpeech(event: SpeechResultsEvent): void {
    const partial = event.value?.[0]?.trim() || ''; if (!partial) return;
    if (this.phase === 'speaking') {
      if (Date.now() - this.speakingStartedAt < 480) return;
      const lower = partial.toLowerCase();
      if (this.parseWakeMatch(partial).detected || BARGE_IN_STOP_WORDS.some((w) => lower === w || lower.startsWith(`${w} `))) void this.interruptAndListen();
      return;
    }
    if (this.phase === 'wakeword_standby') { const wake = this.parseWakeMatch(partial); if (wake.detected) this.publish('capturing_command', wake.trailingCommand); return; }
    if (this.phase === 'capturing_command') this.publish('capturing_command', partial);
  }
  private async onFinalSpeech(event: SpeechResultsEvent): Promise<void> {
    const finalSpoken = event.value?.[0]?.trim() || '';
    if (!finalSpoken) { this.scheduleRecovery(220); return; }
    if (this.phase === 'wakeword_standby') {
      const wake = this.parseWakeMatch(finalSpoken);
      if (!wake.detected) { this.scheduleRecovery(180); return; }
      if (wake.trailingCommand.length >= 2) await this.executeCapturedCommand(wake.trailingCommand);
      else { this.publish('capturing_command', ''); this.scheduleRecovery(140); }
      return;
    }
    if (this.phase === 'capturing_command') {
      const wake = this.parseWakeMatch(finalSpoken);
      await this.executeCapturedCommand(wake.detected && wake.trailingCommand.length >= 2 ? wake.trailingCommand : finalSpoken);
    }
  }
  private async executeCapturedCommand(command: string): Promise<void> {
    this.publish('thinking', command); await this.applyZeroBeepDucking(false);
    try { await Voice.stop(); } catch (_e) {}
    if (this.commandHandler) await this.commandHandler(command);
    if (this.phase === 'thinking' && !this.stopRequested) {
      if (this.loopActive && useVortexStore.getState().wakewordEnabled) await this.startContinuousWakeword();
      else this.publish('idle', '');
    }
  }
  private onSpeechError(_e: SpeechErrorEvent): void { if (!this.stopRequested && (this.phase === 'wakeword_standby' || this.phase === 'capturing_command')) this.scheduleRecovery(320); }
  private onSpeechEnd(): void { if (!this.stopRequested && (this.phase === 'wakeword_standby' || this.phase === 'capturing_command')) this.scheduleRecovery(220); }

  public async speakResponse(rawResponse: string): Promise<void> {
    const sentences = splitSpeechSentences(rawResponse);
    if (sentences.length === 0) {
      if (this.loopActive && useVortexStore.getState().wakewordEnabled && !this.stopRequested) await this.startContinuousWakeword();
      else this.publish('idle', '');
      return;
    }
    await this.haltCurrentAudio(); await this.applyZeroBeepDucking(false);
    this.speakingStartedAt = Date.now(); this.lastResponseText = rawResponse; this.publish('speaking', this.liveTranscript);
    const eng = useVortexStore.getState().ttsEngine;
    for (const sentence of sentences) {
      if (this.stopRequested || this.phase !== 'speaking') break;
      let played = false;
      if (eng === 'android_tts') { await this.speakWithSystemTts(sentence); played = true; }
      else if (eng === 'gemini_tts') played = await this.synthesizeAndPlayGeminiTts(sentence);
      else if (eng === 'elevenlabs') played = await this.synthesizeAndPlayElevenLabs(sentence);
      else {
        played = await this.synthesizeAndPlayElevenLabs(sentence);
        if (!played && this.phase === 'speaking' && !this.stopRequested) played = await this.synthesizeAndPlayGeminiTts(sentence);
      }
      if (!played && this.phase === 'speaking' && !this.stopRequested) await this.speakWithSystemTts(sentence);
    }
    if (this.phase === 'speaking' && !this.stopRequested) {
      if (this.loopActive && useVortexStore.getState().wakewordEnabled) await this.startContinuousWakeword();
      else this.publish('idle', '');
    }
  }
  private async synthesizeAndPlayGeminiTts(sentence: string): Promise<boolean> {
    const store = useVortexStore.getState(); const rawKeys = await store.getRawGeminiKeys();
    if (rawKeys.length === 0) return false;
    const now = Date.now();
    const eligible = rawKeys.filter((raw) => {
      const m = store.geminiKeyPool.find((k) => k.maskedKey === maskKeyForStore(raw));
      return !m || (m.status !== 'invalid' && !(m.status === 'rate_limited' && m.cooldownUntil > now));
    });
    const pool = eligible.length > 0 ? eligible : rawKeys;
    const voiceName = store.geminiTtsVoice || 'Charon';
    for (const model of ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts']) {
      for (let attempt = 0; attempt < pool.length; attempt += 1) {
        if (this.stopRequested || this.phase !== 'speaking') return true;
        const idx = (this.geminiTtsKeyCursor + attempt) % pool.length;
        const apiKey = pool[idx]; const masked = maskKeyForStore(apiKey);
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts: [{ text: sentence }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } } }),
          });
          if (!res.ok) {
            if (res.status === 429) store.markGeminiKeyStatus(masked, 'rate_limited', 90_000);
            else if (res.status === 403) store.markGeminiKeyStatus(masked, 'invalid');
            continue;
          }
          const json = await res.json();
          const inlineData = json?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data)?.inlineData;
          if (!inlineData?.data) continue;
          this.geminiTtsKeyCursor = (idx + 1) % pool.length; store.markGeminiKeyStatus(masked, 'active');
          const mime = String(inlineData.mimeType || 'audio/L16;rate=24000');
          let ext = 'wav'; let b64 = inlineData.data;
          if (mime.includes('L16') || mime.includes('pcm')) {
            const rate = parseInt(mime.match(/rate=(\d+)/)?.[1] || '24000', 10);
            b64 = this.encodeArrayBufferBase64(this.wrapPcmAsWav(this.decodeBase64ToBytes(inlineData.data), rate).buffer as ArrayBuffer);
          } else if (mime.includes('mp3') || mime.includes('mpeg')) ext = 'mp3';
          const uri = `${FileSystem.cacheDirectory}vortex_gem_tts_${Date.now()}.${ext}`;
          await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
          this.lastProvider = `${model} (${voiceName})`; await this.playLocalAudioUri(uri); return true;
        } catch (_e) {}
      }
    }
    return false;
  }

  private decodeBase64ToBytes(base64: string): Uint8Array {
    const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
    const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    const out = new Uint8Array((clean.length * 3) / 4 - pad);
    let p = 0;
    for (let i = 0; i < clean.length; i += 4) {
      const a = table.indexOf(clean[i]), b = table.indexOf(clean[i + 1]), c = table.indexOf(clean[i + 2]), d = table.indexOf(clean[i + 3]);
      out[p++] = (a << 2) | (b >> 4);
      if (c >= 0 && p < out.length) out[p++] = ((b & 15) << 4) | (c >> 2);
      if (d >= 0 && p < out.length) out[p++] = ((c & 3) << 6) | d;
    }
    return out;
  }

  private wrapPcmAsWav(pcm: Uint8Array, sr: number): Uint8Array {
    const wav = new Uint8Array(44 + pcm.length); const v = new DataView(wav.buffer);
    const ws = (o: number, s: string) => { for (let i = 0; i < s.length; i += 1) wav[o + i] = s.charCodeAt(i); };
    ws(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    ws(36, 'data'); v.setUint32(40, pcm.length, true); wav.set(pcm, 44); return wav;
  }

  private async synthesizeAndPlayElevenLabs(sentence: string): Promise<boolean> {
    const store = useVortexStore.getState(); const rawKeys = await store.getRawElevenLabsKeys();
    if (rawKeys.length === 0) return false;
    const now = Date.now();
    const active = rawKeys.filter((raw) => {
      const e = store.elevenLabsKeyPool.find((k) => k.maskedKey === maskKeyForStore(raw));
      return !e || (e.status !== 'invalid' && !(e.status === 'rate_limited' && e.cooldownUntil > now));
    });
    const pool = active.length > 0 ? active : rawKeys; const voiceId = store.elevenLabsVoiceId || 'N2lEZeeBudC5cNxqDtxf';
    for (let attempt = 0; attempt < pool.length; attempt += 1) {
      if (this.stopRequested || this.phase !== 'speaking') return true;
      const idx = (this.elevenKeyCursor + attempt) % pool.length; const apiKey = pool[idx]; const masked = maskKeyForStore(apiKey);
      try {
        const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
          method: 'POST', headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({ text: sentence, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.46, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true } }),
        });
        if (!res.ok) { if (res.status === 429) store.markElevenLabsKeyStatus(masked, 'rate_limited', 90_000); else if (res.status === 401 || res.status === 403) store.markElevenLabsKeyStatus(masked, 'invalid'); continue; }
        const uri = `${FileSystem.cacheDirectory}vortex_voice_${Date.now()}_${attempt}.mp3`;
        await FileSystem.writeAsStringAsync(uri, this.encodeArrayBufferBase64(await res.arrayBuffer()), { encoding: FileSystem.EncodingType.Base64 });
        this.elevenKeyCursor = (idx + 1) % pool.length; this.lastProvider = `ElevenLabs Node #${idx + 1}`; store.markElevenLabsKeyStatus(masked, 'active');
        await this.playLocalAudioUri(uri); return true;
      } catch (_e) {}
    }
    return false;
  }

  private async playLocalAudioUri(uri: string): Promise<void> {
    if (this.stopRequested || this.phase !== 'speaking') { try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch (_e) {} return; }
    const stealth = useVortexStore.getState().orbStealthMode;
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, shouldDuckAndroid: true, playThroughEarpieceAndroid: stealth });
    const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true, volume: stealth ? 0.45 : 1.0 });
    this.activeSound = sound;
    await new Promise<void>((resolve) => sound.setOnPlaybackStatusUpdate((st) => { if (!st.isLoaded || st.didJustFinish) resolve(); }));
    await this.haltCurrentAudio();
    try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch (_e) {}
  }

  private async speakWithSystemTts(sentence: string): Promise<void> {
    const store = useVortexStore.getState(); this.lastProvider = 'Android Neural TTS';
    await new Promise<void>((resolve) => Speech.speak(sentence, { language: store.voiceLanguage || 'hi-IN', rate: store.orbStealthMode ? 0.94 : 1.03, volume: store.orbStealthMode ? 0.45 : 1.0, onDone: () => resolve(), onError: () => resolve(), onStopped: () => resolve() }));
  }
  private async haltCurrentAudio(): Promise<void> {
    if (this.activeSound) { try { await this.activeSound.stopAsync(); await this.activeSound.unloadAsync(); } catch (_e) {} this.activeSound = null; }
  }
  private encodeArrayBufferBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer); const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0, n = (a << 16) | (b << 8) | c;
      out += alpha[(n >> 18) & 63] + alpha[(n >> 12) & 63] + (i + 1 < bytes.length ? alpha[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? alpha[n & 63] : '=');
    }
    return out;
  }
}

export const vortexVoiceWakeword = new VortexVoiceWakewordEngine();
