import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { DeviceEventEmitter, EmitterSubscription, NativeModules } from 'react-native';
import { scanVortexAssets } from './vortexAssetProvisioner';

export type KeyHealthStatus = 'HEALTHY' | 'COOLDOWN_15M' | 'EXHAUSTED' | 'INVALID';

export interface ElevenLabsKeySlot {
  slot: number;
  key: string;
  status: KeyHealthStatus;
  cooldownUntil: number;
}

export interface ElevenLabsConfig {
  voiceId: string;
  modelId: 'eleven_flash_v2_5' | 'eleven_multilingual_v2';
}

const EL_KEYS_STORAGE = 'vortex_elevenlabs_5slots_v5';
const EL_CFG_STORAGE = 'vortex_elevenlabs_cfg_v5';

export const ELEVENLABS_VOICES: Record<string, string> = {
  Adam: 'pNInz6obpgDQGcFmaJgB',
  Rachel: '21m00Tcm4TlvDq8ikWAM',
  Antoni: 'ErXwobaYiN019PkySvjV',
  Bella: 'EXAVITQu4vr4xnSDxMaL',
};

let activeSound: Audio.Sound | null = null;
let isCancelled = false;
let wakewordSub: EmitterSubscription | null = null;
let speechFinalSub: EmitterSubscription | null = null;
let voiceErrorSub: EmitterSubscription | null = null;

export async function getElevenLabsSlots(): Promise<ElevenLabsKeySlot[]> {
  const defaults: ElevenLabsKeySlot[] = [0, 1, 2, 3, 4].map((slot) => ({
    slot,
    key: '',
    status: 'HEALTHY',
    cooldownUntil: 0,
  }));
  try {
    const raw = await SecureStore.getItemAsync(EL_KEYS_STORAGE);
    if (!raw) return defaults;
    const saved: ElevenLabsKeySlot[] = JSON.parse(raw);
    return defaults.map((d) => {
      const match = saved.find((s) => s.slot === d.slot);
      if (!match) return d;
      if (match.status === 'COOLDOWN_15M' && Date.now() > match.cooldownUntil) {
        return { ...match, status: 'HEALTHY', cooldownUntil: 0 };
      }
      return match;
    });
  } catch {
    return defaults;
  }
}

export async function saveElevenLabsSlots(slots: ElevenLabsKeySlot[]): Promise<void> {
  await SecureStore.setItemAsync(EL_KEYS_STORAGE, JSON.stringify(slots.slice(0, 5)));
}

export async function getElevenLabsConfig(): Promise<ElevenLabsConfig> {
  try {
    const raw = await SecureStore.getItemAsync(EL_CFG_STORAGE);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { voiceId: ELEVENLABS_VOICES.Adam, modelId: 'eleven_flash_v2_5' };
}

export async function saveElevenLabsConfig(cfg: ElevenLabsConfig): Promise<void> {
  await SecureStore.setItemAsync(EL_CFG_STORAGE, JSON.stringify(cfg));
}

export async function stopCurrentSpeech(): Promise<void> {
  isCancelled = true;
  if (activeSound) {
    try {
      await activeSound.stopAsync();
      await activeSound.unloadAsync();
    } catch {}
    activeSound = null;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b1 >> 2];
    out += chars[((b1 & 3) << 4) | (b2 >> 4)];
    out += i + 1 < bytes.length ? chars[((b2 & 15) << 2) | (b3 >> 6)] : '=';
    out += i + 2 < bytes.length ? chars[b3 & 63] : '=';
  }
  return out;
}

async function synthesizeElevenLabsSentence(text: string): Promise<string | null> {
  const slots = await getElevenLabsSlots();
  const cfg = await getElevenLabsConfig();
  let modified = false;

  for (const slot of slots) {
    if (!slot.key || slot.key.trim().length < 10) continue;
    if (slot.status === 'INVALID' || slot.status === 'EXHAUSTED') continue;
    if (slot.status === 'COOLDOWN_15M' && Date.now() < slot.cooldownUntil) continue;

    try {
      const resp = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.voiceId)}?output_format=mp3_44100_128`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': slot.key.trim(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            text,
            model_id: cfg.modelId,
            voice_settings: { stability: 0.48, similarity_boost: 0.78 },
          }),
        }
      );

      if (resp.ok) {
        const buf = await resp.arrayBuffer();
        const b64 = arrayBufferToBase64(buf);
        const fileUri = `${FileSystem.cacheDirectory}el_${Date.now()}_${slot.slot}.mp3`;
        await FileSystem.writeAsStringAsync(fileUri, b64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (modified) await saveElevenLabsSlots(slots);
        return fileUri;
      }

      modified = true;
      if (resp.status === 401) {
        slot.status = 'INVALID';
      } else if (resp.status === 429) {
        slot.status = 'COOLDOWN_15M';
        slot.cooldownUntil = Date.now() + 15 * 60 * 1000;
      } else if (resp.status === 402 || resp.status === 403) {
        slot.status = 'EXHAUSTED';
      }
    } catch {}
  }

  if (modified) await saveElevenLabsSlots(slots);
  return null;
}

async function playAudioFileBlocking(uri: string): Promise<void> {
  if (isCancelled) return;
  const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true });
  activeSound = sound;
  await new Promise<void>((resolve) => {
    sound.setOnPlaybackStatusUpdate((status) => {
      if (!status.isLoaded || status.didJustFinish || isCancelled) {
        resolve();
      }
    });
  });
  try {
    await sound.unloadAsync();
  } catch {}
  if (activeSound === sound) activeSound = null;
}

export async function speakVortexResponse(fullText: string): Promise<void> {
  await stopCurrentSpeech();
  isCancelled = false;

  const cleanText = fullText.replace(/```[\s\S]*?```/g, 'Code block generated.').replace(/[#*_`]/g, '').trim();
  if (!cleanText) return;

  const sentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1)
    .slice(0, 12);

  for (const sentence of sentences) {
    if (isCancelled) break;
    const elUri = await synthesizeElevenLabsSentence(sentence);
    if (isCancelled) break;

    if (elUri) {
      await playAudioFileBlocking(elUri);
    } else if (NativeModules.VortexVoiceEngine?.synthesizeOffline || NativeModules.VortexBridge?.speakOfflineTts) {
      const outWav = `${FileSystem.cacheDirectory?.replace('file://', '') || '/data/user/0/com.vortex.app/cache/'}offline_${Date.now()}.wav`;
      let wavPath = '';
      if (NativeModules.VortexVoiceEngine?.synthesizeOffline) {
        wavPath = await NativeModules.VortexVoiceEngine.synthesizeOffline(sentence, outWav);
      } else if (NativeModules.VortexBridge?.speakOfflineTts) {
        wavPath = await NativeModules.VortexBridge.speakOfflineTts(sentence, outWav);
      }
      if (wavPath && !isCancelled) {
        await playAudioFileBlocking(`file://${wavPath}`);
      }
    }
  }
}

export async function startNativeWakewordDaemon(
  onWakeword: () => void,
  onFinalTranscript: (transcript: string) => void
): Promise<boolean> {
  wakewordSub?.remove();
  speechFinalSub?.remove();
  voiceErrorSub?.remove();

  wakewordSub = DeviceEventEmitter.addListener('onWakewordDetected', () => {
    stopCurrentSpeech().catch(() => {});
    onWakeword();
  });

  speechFinalSub = DeviceEventEmitter.addListener('onSpeechFinal', (evt: { text?: string }) => {
    if (evt?.text && evt.text.trim().length > 0) {
      onFinalTranscript(evt.text.trim());
    }
  });

  voiceErrorSub = DeviceEventEmitter.addListener('onVoiceError', async () => {
    try {
      const Voice = require('@react-native-voice/voice').default;
      Voice.onSpeechResults = (e: { value?: string[] }) => {
        const text = e?.value?.[0]?.trim();
        if (text) onFinalTranscript(text);
      };
      await Voice.start('en-US');
    } catch {}
  });

  const assets = await scanVortexAssets();
  const engineModule = NativeModules.VortexBridge?.startVoiceEngine
    ? NativeModules.VortexBridge
    : NativeModules.VortexVoiceEngine;
  if (engineModule?.startVoiceEngine) {
    return Boolean(await engineModule.startVoiceEngine({
      wakewordDir: assets.wakewordDir,
      sttDir: assets.sttDir,
      ttsDir: assets.ttsDir,
      wakewordFiles: assets.wakewordFiles,
      sttFiles: assets.sttFiles,
      ttsFiles: assets.ttsFiles,
    }));
  } else if (engineModule?.startVoiceLoop) {
    engineModule.startVoiceLoop(assets.wakewordDir, assets.sttDir);
    return true;
  }
  return false;
}

export const vortexVoiceWakeword = {
  initializeWakeword: async () => {
    return startNativeWakewordDaemon(() => {}, () => {});
  }
};
