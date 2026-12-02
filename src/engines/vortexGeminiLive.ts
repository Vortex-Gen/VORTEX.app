export class VortexGeminiLiveClient {
  private ws: WebSocket | null = null;

  public connect(apiKey: string, onAudio: (b64: string) => void): void {
    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${apiKey}`;
    this.ws = new WebSocket(url);
    this.ws.onopen = () => {};
    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.audio) {
          onAudio(data.audio);
        }
      } catch (e) {
      }
    };
  }

  public sendAudioChunk(b64: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ realTimeInput: { mediaChunks: [{ mimeType: 'audio/pcm', data: b64 }] } }));
    }
  }

  public disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
