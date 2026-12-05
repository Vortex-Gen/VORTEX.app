import { getGeminiApiKeys } from './vortexLlmRouter';
import { stopCurrentSpeech } from './vortexVoiceWakeword';

export interface GeminiLiveCallbacks {
  onStateChange: (state: 'CONNECTING' | 'LIVE' | 'DISCONNECTED' | 'ERROR') => void;
  onTranscriptDelta: (text: string) => void;
  onAudioChunkBase64: (pcmBase64: string) => void;
  onBargeInDetected: () => void;
}

export class VortexGeminiLiveSession {
  private ws: WebSocket | null = null;
  private callbacks: GeminiLiveCallbacks;
  private isConnected = false;

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
  }

  public async connect(systemPrompt?: string): Promise<void> {
    const keys = await getGeminiApiKeys();
    if (keys.length === 0) {
      this.callbacks.onStateChange('ERROR');
      return;
    }

    this.disconnect();
    this.callbacks.onStateChange('CONNECTING');

    const liveModels = [
      'models/gemini-2.5-flash-native-audio-preview-12-2025',
      'models/gemini-2.0-flash-live-001',
      'models/gemini-2.0-flash-exp',
    ];
    await this.connectWithFallback(keys, 0, liveModels, 0, systemPrompt);
  }

  private async connectWithFallback(
    keys: string[],
    keyIdx: number,
    models: string[],
    modelIdx: number,
    systemPrompt?: string
  ): Promise<void> {
    const apiKey = keys[keyIdx];
    if (!apiKey) {
      this.callbacks.onStateChange('ERROR');
      return;
    }
    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
    const socket = new WebSocket(wsUrl);
    this.ws = socket;
    let setupConfirmed = false;

    socket.onopen = () => {
      this.isConnected = true;
      const setupPayload = {
        setup: {
          model: models[modelIdx],
          generationConfig: {
            responseModalities: ['AUDIO', 'TEXT'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Aoede',
                },
              },
            },
          },
          systemInstruction: {
            parts: [
              {
                text: systemPrompt || 'You are VORTEX Live, an ultra-fast real-time screen and voice co-pilot.',
              },
            ],
          },
        },
      };
      socket.send(JSON.stringify(setupPayload));
      setTimeout(() => {
        if (this.ws === socket && this.isConnected) {
          setupConfirmed = true;
          this.callbacks.onStateChange('LIVE');
        }
      }, 450);
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(typeof event.data === 'string' ? event.data : '');
        const serverContent = msg?.serverContent;
        if (serverContent?.interrupted) {
          stopCurrentSpeech().catch(() => {});
          this.callbacks.onBargeInDetected();
          return;
        }
        const parts = serverContent?.modelTurn?.parts;
        if (Array.isArray(parts)) {
          for (const p of parts) {
            if (typeof p.text === 'string' && p.text.length > 0) {
              this.callbacks.onTranscriptDelta(p.text);
            }
            if (p.inlineData?.data && typeof p.inlineData.mimeType === 'string' && p.inlineData.mimeType.startsWith('audio/')) {
              this.callbacks.onAudioChunkBase64(p.inlineData.data);
            }
          }
        }
      } catch {}
    };

    socket.onerror = () => {
      this.callbacks.onStateChange('ERROR');
    };

    socket.onclose = () => {
      this.isConnected = false;
      if (!setupConfirmed) {
        if (modelIdx + 1 < models.length) {
          void this.connectWithFallback(keys, keyIdx, models, modelIdx + 1, systemPrompt);
          return;
        }
        if (keyIdx + 1 < keys.length) {
          void this.connectWithFallback(keys, keyIdx + 1, models, 0, systemPrompt);
          return;
        }
      }
      this.callbacks.onStateChange('DISCONNECTED');
    };
  }

  public sendPcm16kChunk(pcmBase64: string): void {
    if (!this.ws || !this.isConnected || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          mediaChunks: [
            {
              mimeType: 'audio/pcm;rate=16000',
              data: pcmBase64,
            },
          ],
        },
      })
    );
  }

  public sendScreenFrameJpeg512(jpegBase64: string): void {
    if (!this.ws || !this.isConnected || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          mediaChunks: [
            {
              mimeType: 'image/jpeg',
              data: jpegBase64,
            },
          ],
        },
      })
    );
  }

  public sendUserTextTurn(text: string): void {
    if (!this.ws || !this.isConnected || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: true,
        },
      })
    );
  }

  public triggerInstantBargeIn(): void {
    stopCurrentSpeech().catch(() => {});
    this.callbacks.onBargeInDetected();
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.isConnected = false;
  }
}
