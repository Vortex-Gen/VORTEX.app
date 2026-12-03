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

    const apiKey = keys[0];
    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;

    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = () => {
      this.isConnected = true;
      this.callbacks.onStateChange('LIVE');
      const setupPayload = {
        setup: {
          model: 'models/gemini-2.0-flash-exp',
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
