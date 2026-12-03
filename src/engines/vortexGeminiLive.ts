import { Platform } from 'react-native';

export interface GeminiLiveConfig {
  apiKey: string;
  model?: string;
  onAudioData?: (pcmBuffer: ArrayBuffer) => void;
  onTranscript?: (text: string, isFinal: boolean) => void;
  onError?: (error: any) => void;
  onClose?: () => void;
}

class VortexGeminiLiveEngine {
  private ws: WebSocket | null = null;
  private isConnected = false;
  private frameIntervalId: any = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;
  private lastConfig: GeminiLiveConfig | null = null;

  public async connect(config: GeminiLiveConfig): Promise<void> {
    this.lastConfig = config;
    const modelName = config.model || 'gemini-3.5-flash-lite';
    const host = 'generativelanguage.googleapis.com';
    const url = `wss://${host}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${config.apiKey}`;

    return new Promise((resolve, reject) => {
      try {
        if (this.ws) {
          this.disconnect();
        }

        const connectionTimeout = setTimeout(() => {
          if (!this.isConnected) {
            this.disconnect();
            reject(new Error('Connection timeout to Gemini Live WebSocket'));
          }
        }, 10000);

        this.ws = new WebSocket(url);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onopen = () => {
          clearTimeout(connectionTimeout);
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.sendInitialSetup(modelName);
          resolve();
        };

        this.ws.onmessage = (event) => {
          this.handleServerMessage(event, config);
        };

        this.ws.onerror = (error) => {
          clearTimeout(connectionTimeout);
          if (config.onError) {
            try {
              config.onError(error);
            } catch (err) {}
          }
          reject(error);
        };

        this.ws.onclose = () => {
          clearTimeout(connectionTimeout);
          this.isConnected = false;
          this.stopFrameStreaming();
          if (config.onClose) {
            try {
              config.onClose();
            } catch (err) {}
          }
          this.handleReconnect();
        };
      } catch (err) {
        if (config.onError) {
          try {
            config.onError(err);
          } catch (handlerErr) {}
        }
        reject(err);
      }
    });
  }

  private handleReconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts && this.lastConfig) {
      this.reconnectAttempts++;
      setTimeout(() => {
        if (!this.isConnected && this.lastConfig) {
          this.connect(this.lastConfig).catch(() => {});
        }
      }, 2000 * this.reconnectAttempts);
    }
  }

  private sendInitialSetup(model: string): void {
    if (!this.ws || !this.isConnected) return;
    try {
      const setupMessage = {
        setup: {
          model: `models/${model}`,
          generationConfig: {
            responseModalities: ['AUDIO', 'TEXT'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Puck',
                },
              },
            },
          },
        },
      };
      this.ws.send(JSON.stringify(setupMessage));
    } catch (err) {}
  }

  private handleServerMessage(event: MessageEvent, config: GeminiLiveConfig): void {
    try {
      if (typeof event.data === 'string') {
        const parsed = JSON.parse(event.data);
        if (parsed.serverContent && parsed.serverContent.modelTurn) {
          const parts = parsed.serverContent.modelTurn.parts || [];
          for (const part of parts) {
            if (part.text && config.onTranscript) {
              try {
                config.onTranscript(part.text, false);
              } catch (err) {}
            }
          }
        }
      } else if (event.data instanceof ArrayBuffer) {
        if (config.onAudioData) {
          try {
            config.onAudioData(event.data);
          } catch (err) {}
        }
      }
    } catch (err) {
      if (config.onError) {
        try {
          config.onError(err);
        } catch (handlerErr) {}
      }
    }
  }

  public sendAudioChunk(pcm16pcm: ArrayBuffer): void {
    if (!this.ws || !this.isConnected) return;
    try {
      const base64Audio = this.arrayBufferToBase64(pcm16pcm);
      const msg = {
        realtimeInput: {
          mediaChunks: [
            {
              mimeType: 'audio/pcm;rate=16000',
              data: base64Audio,
            },
          ],
        },
      };
      this.ws.send(JSON.stringify(msg));
    } catch (err) {}
  }

  public sendVideoFrame(jpegBase64: string): void {
    if (!this.ws || !this.isConnected) return;
    try {
      const msg = {
        realtimeInput: {
          mediaChunks: [
            {
              mimeType: 'image/jpeg',
              data: jpegBase64,
            },
          ],
        },
      };
      this.ws.send(JSON.stringify(msg));
    } catch (err) {}
  }

  public startScreenFrameStreaming(captureFrameFn: () => Promise<string>): void {
    this.stopFrameStreaming();
    this.frameIntervalId = setInterval(async () => {
      try {
        if (!this.isConnected) return;
        const frame = await captureFrameFn();
        if (frame) {
          this.sendVideoFrame(frame);
        }
      } catch (err) {}
    }, 1000);
  }

  public stopFrameStreaming(): void {
    if (this.frameIntervalId) {
      try {
        clearInterval(this.frameIntervalId);
      } catch (err) {}
      this.frameIntervalId = null;
    }
  }

  public interrupt(): void {
    if (!this.ws || !this.isConnected) return;
    try {
      const msg = {
        clientContent: {
          turns: [],
          turnComplete: true,
        },
      };
      this.ws.send(JSON.stringify(msg));
    } catch (err) {}
  }

  public disconnect(): void {
    this.stopFrameStreaming();
    this.reconnectAttempts = this.maxReconnectAttempts;
    if (this.ws) {
      try {
        this.ws.close();
      } catch (err) {}
      this.ws = null;
    }
    this.isConnected = false;
  }

  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    try {
      let binary = '';
      const bytes = new Uint8Array(buffer);
      const len = bytes.byteLength;
      const chunkSize = 0x8000;
      for (let i = 0; i < len; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode.apply(null, Array.from(chunk));
      }
      return btoa(binary);
    } catch (err) {
      let binary = '';
      const bytes = new Uint8Array(buffer);
      const len = bytes.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    }
  }
}

export const vortexGeminiLive = new VortexGeminiLiveEngine();
