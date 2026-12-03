import * as Speech from 'expo-speech';
import * as FileSystem from 'expo-file-system';
import {
  getAllElevenLabsSlots,
  getOptimalElevenLabsKey,
  loadVaultSettings,
  reportElevenLabsKeyError,
} from './vortexBrainVault';

const DEFAULT_VOICE_ID = 'pNInz6obpgDQGcFmaJgB';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out +=
      chars[(triple >> 18) & 63] +
      chars[(triple >> 12) & 63] +
      (i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? chars[triple & 63] : '=');
  }
  return out;
}

export async function speakVortexText(
  text: string,
  preferredVoiceId?: string
): Promise<{ mode: 'elevenlabs' | 'offline_tts'; audioUri?: string }> {
  const clean = text.replace(/```[\s\S]*?```/g, 'Code block generated.').replace(/[*#_`]/g, '').trim();
  if (!clean) return { mode: 'offline_tts' };

  const slots = await getAllElevenLabsSlots().catch(() => []);
  const settings: any = await loadVaultSettings().catch(() => ({}));
  const candidates: Array<{ id: string; key: string; voiceId: string }> = [];

  for (const slot of slots) {
    const s = slot as any;
    const key = String(s?.key || s?.apiKey || s?.secret || '').trim();
    const exhausted = Boolean(s?.exhausted || s?.isExhausted || s?.disabled);
    if (key && !exhausted) {
      candidates.push({
        id: String(s?.id || 'slot_0'),
        key,
        voiceId: preferredVoiceId || s?.voiceId || s?.voice || settings?.elevenLabsVoiceId || DEFAULT_VOICE_ID,
      });
    }
  }

  if (candidates.length === 0) {
    const fallbackKey = await getOptimalElevenLabsKey().catch(() => null);
    if (fallbackKey) {
      candidates.push({
        id: 'optimal',
        key: fallbackKey,
        voiceId: preferredVoiceId || settings?.elevenLabsVoiceId || DEFAULT_VOICE_ID,
      });
    }
  }

  for (const item of candidates) {
    try {
      const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${item.voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': item.key,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: clean.slice(0, 1200),
          model_id: 'eleven_flash_v2_5',
          voice_settings: { stability: 0.45, similarity_boost: 0.78 },
        }),
      });

      if (resp.status === 401 || resp.status === 429) {
        await reportElevenLabsKeyError(item.id).catch(() => {});
        continue;
      }

      if (resp.ok) {
        const buf = await resp.arrayBuffer();
        const uri = `${FileSystem.cacheDirectory}vortex_tts_${Date.now()}.mp3`;
        await FileSystem.writeAsStringAsync(uri, arrayBufferToBase64(buf), {
          encoding: FileSystem.EncodingType.Base64,
        });
        return { mode: 'elevenlabs', audioUri: uri };
      }
    } catch {}
  }

  Speech.stop();
  Speech.speak(clean.slice(0, 1500), {
    language: 'en-IN',
    pitch: 0.96,
    rate: 1.02,
  });
  return { mode: 'offline_tts' };
}

export function stopVortexSpeech(): void {
  Speech.stop();
}
