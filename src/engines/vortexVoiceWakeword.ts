import { NativeModules, Platform } from 'react-native';

export type ElevenKeySlot = 0 | 1 | 2 | 3 | 4;
export type ElevenKeyStatus = 'HEALTHY' | 'COOLDOWN_15M' | 'EXHAUSTED' | 'INVALID';

export interface ElevenKeyConfig {
  slot: ElevenKeySlot;
  apiKey: string;
  status: ElevenKeyStatus;
  quotaUsed: number;
  lastFailureTime: number;
}

export interface WakewordState {
  isListening: boolean;
  activeSlot: ElevenKeySlot;
  keys: Record<ElevenKeySlot, ElevenKeyConfig>;
  selectedVoice: string;
  modelId: string;
  offlineModeForced: boolean;
  piperModelPath: string;
  audioSampleRate: number;
  totalSynthesizedBytes: number;
  errorLog: string[];
}

const DEFAULT_KEYS: Record<ElevenKeySlot, ElevenKeyConfig> = {
  0: { slot: 0, apiKey: '', status: 'HEALTHY', quotaUsed: 0, lastFailureTime: 0 },
  1: { slot: 1, apiKey: '', status: 'HEALTHY', quotaUsed: 0, lastFailureTime: 0 },
  2: { slot: 2, apiKey: '', status: 'HEALTHY', quotaUsed: 0, lastFailureTime: 0 },
  3: { slot: 3, apiKey: '', status: 'HEALTHY', quotaUsed: 0, lastFailureTime: 0 },
  4: { slot: 4, apiKey: '', status: 'HEALTHY', quotaUsed: 0, lastFailureTime: 0 },
};

class VortexVoiceWakewordEngine {
  private state: WakewordState = {
    isListening: false,
    activeSlot: 0,
    keys: DEFAULT_KEYS,
    selectedVoice: 'Adam',
    modelId: 'eleven_flash_v2_5',
    offlineModeForced: false,
    piperModelPath: '/storage/emulated/0/Vortex/model/tts/en_US-lessac-medium.onnx',
    audioSampleRate: 22050,
    totalSynthesizedBytes: 0,
    errorLog: [],
  };

  private audioQueue: string[] = [];
  private isProcessingQueue = false;
  private retryAttemptsMap: Record<string, number> = {};

  public async initializeWakeword(): Promise<void> {
    try {
      if (Platform.OS === 'android' && NativeModules.VortexWakewordModule) {
        await Promise.race([
          NativeModules.VortexWakewordModule.initializeSherpaWakeword('Hey Vortex'),
          new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_WAKEWORD_INIT')), 5000))
        ]);
      }
    } catch (err: any) {
      this.logError('initializeWakeword', err?.message || 'Unknown error');
    }
  }

  public async startListening(onWakewordDetected: () => void): Promise<void> {
    this.state.isListening = true;
    try {
      if (Platform.OS === 'android' && NativeModules.VortexWakewordModule) {
        await NativeModules.VortexWakewordModule.startListeningForWakeword((detected: boolean) => {
          if (detected && this.state.isListening) {
            onWakewordDetected();
          }
        });
      }
    } catch (err: any) {
      this.state.isListening = false;
      this.logError('startListening', err?.message || 'Unknown error');
    }
  }

  public async stopListening(): Promise<void> {
    this.state.isListening = false;
    try {
      if (Platform.OS === 'android' && NativeModules.VortexWakewordModule) {
        await NativeModules.VortexWakewordModule.stopListeningForWakeword();
      }
    } catch (err: any) {
      this.logError('stopListening', err?.message || 'Unknown error');
    }
  }

  public setApiKey(slot: ElevenKeySlot, apiKey: string): void {
    try {
      this.state.keys[slot] = {
        ...this.state.keys[slot],
        apiKey: apiKey.trim(),
        status: apiKey.trim() ? 'HEALTHY' : 'INVALID',
        lastFailureTime: 0,
      };
    } catch (err: any) {
      this.logError('setApiKey', err?.message || 'Unknown error');
    }
  }

  public selectVoice(voiceName: string): void {
    this.state.selectedVoice = voiceName;
  }

  public setModel(modelId: string): void {
    this.state.modelId = modelId;
  }

  public setForcedOffline(forced: boolean): void {
    this.state.offlineModeForced = forced;
  }

  private getNextHealthySlot(): ElevenKeySlot | null {
    if (this.state.offlineModeForced) {
      return null;
    }

    const slots: ElevenKeySlot[] = [0, 1, 2, 3, 4];
    const current = this.state.activeSlot;
    const ordered = [...slots.slice(current), ...slots.slice(0, current)];

    for (const slot of ordered) {
      const cfg = this.state.keys[slot];
      if (cfg.apiKey && cfg.status === 'HEALTHY') {
        return slot;
      }
    }

    const now = Date.now();
    for (const slot of ordered) {
      const cfg = this.state.keys[slot];
      if (cfg.apiKey && cfg.status === 'COOLDOWN_15M' && now - cfg.lastFailureTime > 900000) {
        cfg.status = 'HEALTHY';
        return slot;
      }
    }

    return null;
  }

  public async synthesizeSpeech(text: string): Promise<ArrayBuffer | null> {
    const cleanText = text.replace(/[*_#`[\]()]/g, '').trim();
    if (!cleanText) {
      return null;
    }

    const slot = this.getNextHealthySlot();
    if (slot === null) {
      return this.synthesizePiperFallback(cleanText);
    }

    this.state.activeSlot = slot;
    const cfg = this.state.keys[slot];

    const retryKey = `${slot}_${cleanText.substring(0, 15)}`;
    const currentRetries = this.retryAttemptsMap[retryKey] || 0;
    if (currentRetries > 2) {
      delete this.retryAttemptsMap[retryKey];
      cfg.status = 'COOLDOWN_15M';
      cfg.lastFailureTime = Date.now();
      return this.synthesizeSpeech(cleanText);
    }

    try {
      const voiceIdMap: Record<string, string> = {
        Adam: 'pNInz6obpgDQGcFmaJgB',
        Rachel: '21m00Tcm4TlvDq8ikWAM',
        Antoni: 'ErXwobaYiN019PkySvjV',
        Bella: 'EXAVITQu4vr4xnSDxMaL',
      };
      const vId = voiceIdMap[this.state.selectedVoice] || voiceIdMap['Adam'];

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${vId}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': cfg.apiKey,
        },
        body: JSON.stringify({
          text: cleanText,
          model_id: this.state.modelId,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
            style: 0.0,
            use_speaker_boost: true,
          },
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          cfg.status = 'INVALID';
        } else if (response.status === 429) {
          cfg.status = 'COOLDOWN_15M';
          cfg.lastFailureTime = Date.now();
        } else {
          cfg.status = 'COOLDOWN_15M';
          cfg.lastFailureTime = Date.now();
        }
        this.retryAttemptsMap[retryKey] = currentRetries + 1;
        return this.synthesizeSpeech(cleanText);
      }

      delete this.retryAttemptsMap[retryKey];
      cfg.quotaUsed += cleanText.length;
      const buffer = await response.arrayBuffer();
      this.state.totalSynthesizedBytes += buffer.byteLength;
      return buffer;
    } catch (err: any) {
      cfg.status = 'COOLDOWN_15M';
      cfg.lastFailureTime = Date.now();
      this.logError('synthesizeSpeech', err?.message || 'Network failure');
      this.retryAttemptsMap[retryKey] = currentRetries + 1;
      return this.synthesizeSpeech(cleanText);
    }
  }

  private async synthesizePiperFallback(text: string): Promise<ArrayBuffer | null> {
    try {
      if (Platform.OS === 'android' && NativeModules.VortexPiperModule) {
        const base64Audio = await Promise.race([
          NativeModules.VortexPiperModule.synthesizeOffline(text, this.state.piperModelPath),
          new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_PIPER_SYNTHESIS')), 6000))
        ]) as string;

        if (base64Audio) {
          const binaryString = atob(base64Audio);
          const len = binaryString.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          this.state.totalSynthesizedBytes += bytes.buffer.byteLength;
          return bytes.buffer;
        }
      }
    } catch (err: any) {
      this.logError('synthesizePiperFallback', err?.message || 'Unknown piper error');
    }
    return null;
  }

  public async queueUtterance(text: string): Promise<void> {
    try {
      this.audioQueue.push(text);
      if (!this.isProcessingQueue) {
        this.isProcessingQueue = true;
        while (this.audioQueue.length > 0) {
          const nextText = this.audioQueue.shift();
          if (nextText) {
            await this.synthesizeSpeech(nextText);
          }
        }
        this.isProcessingQueue = false;
      }
    } catch (err: any) {
      this.isProcessingQueue = false;
      this.logError('queueUtterance', err?.message || 'Queue failure');
    }
  }

  public clearQueue(): void {
    this.audioQueue = [];
    this.isProcessingQueue = false;
  }

  public getEngineState(): WakewordState {
    return { 
      ...this.state,
      keys: {
        0: { ...this.state.keys[0] },
        1: { ...this.state.keys[1] },
        2: { ...this.state.keys[2] },
        3: { ...this.state.keys[3] },
        4: { ...this.state.keys[4] },
      },
      errorLog: [...this.state.errorLog]
    };
  }

  private logError(category: string, message: string): void {
    const entry = `[${new Date().toISOString()}] [${category}] ${message}`;
    this.state.errorLog.unshift(entry);
    if (this.state.errorLog.length > 50) {
      this.state.errorLog.pop();
    }
  }
}

export const vortexVoiceWakeword = new VortexVoiceWakewordEngine();
