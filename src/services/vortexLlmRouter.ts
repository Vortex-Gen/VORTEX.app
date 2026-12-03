import { NativeModules } from 'react-native';
import { VortexVault } from './vortexBrainVault';
import { runLocalGgufCompletion } from './vortexOfflineModels';

export interface ChatTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export async function generateVortexResponse(opts: {
  prompt: string;
  systemPrompt?: string;
  history?: ChatTurn[];
  preferOffline?: boolean;
  onChunk?: (text: string) => void;
}): Promise<{ text: string; provider: string }> {
  await VortexVault.init();
  const sys =
    opts.systemPrompt ||
    'You are VORTEX, an ultra-fast autonomous AI peer. Give direct, accurate answers. When writing code, output clean, uncommented source code unless comments are explicitly requested.';

  if (!opts.preferOffline) {
    const totalKeys = VortexVault.getGeminiKeys().length;
    const attempts = Math.max(totalKeys, 1);

    for (let i = 0; i < attempts; i++) {
      const apiKey = VortexVault.getNextGeminiKey();
      if (!apiKey) break;

      try {
        const contents = (opts.history || []).slice(-10).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));
        contents.push({ role: 'user', parts: [{ text: opts.prompt }] });

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 22000);

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sys }] },
            contents,
            generationConfig: { temperature: 0.45, maxOutputTokens: 4096 },
          }),
        });
        clearTimeout(timer);

        if (res.status === 429 || res.status === 403 || res.status === 400) {
          VortexVault.reportGeminiKeyError(apiKey);
          continue;
        }
        if (!res.ok) continue;

        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
        if (text.trim()) {
          if (opts.onChunk) opts.onChunk(text);
          return { text: text.trim(), provider: 'Gemini 2.5 Flash' };
        }
      } catch {
        VortexVault.reportGeminiKeyError(apiKey);
      }
    }
  }

  const localReply = await runLocalGgufCompletion(sys, opts.prompt, opts.onChunk);
  return { text: localReply, provider: 'Local Qwen2.5-Coder GGUF' };
}

export async function speakVortexReply(text: string): Promise<void> {
  const clean = text.replace(/```[\s\S]*?```/g, 'Code block generated.').replace(/[#*_`]/g, '').trim();
  if (!clean) return;

  const bridge = NativeModules.VortexBridge;
  const apiKey = VortexVault.getNextElevenLabsKey();
  const voiceId = VortexVault.getVoiceId();

  if (apiKey) {
    try {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: clean.slice(0, 600),
          model_id: 'eleven_turbo_v2_5',
          voice_settings: { stability: 0.45, similarity_boost: 0.78 },
        }),
      });
      if (res.ok) {
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        const b64 = global.btoa ? global.btoa(binary) : '';
        if (b64 && bridge?.synthesizeSpeech) {
          bridge.synthesizeSpeech(clean, b64);
          return;
        }
      }
    } catch {}
  }

  if (bridge?.synthesizeSpeech) {
    bridge.synthesizeSpeech(clean, null);
  }
}
