import * as Speech from 'expo-speech';
import { File, Paths } from 'expo-file-system';
import { getVaultKeys } from './vortexBrainVault';

const DEFAULT_VOICE_ID = 'pNInz6obpgDQGcFmaJgB';
const deadElevenKeys = new Set<string>();

export async function speakVortexText(text: string, preferredVoiceId?: string): Promise<'elevenlabs' | 'offline_tts'> {
  const clean = text.replace(/```[\s\S]*?```/g, 'Code block generated.').replace(/[*#_`]/g, '').trim();
  if (!clean) return 'offline_tts';

  const vault = await getVaultKeys();
  const keys = (vault.elevenLabsKeys || []).filter((k: string) => k && !deadElevenKeys.has(k));
  const voiceId = preferredVoiceId || vault.elevenLabsVoiceId || DEFAULT_VOICE_ID;

  for (const key of keys) {
    try {
      const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': key,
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
        deadElevenKeys.add(key);
        continue;
      }

      if (resp.ok) {
        const buffer = await resp.arrayBuffer();
        const outFile = new File(Paths.cache, `vortex_tts_${Date.now()}.mp3`);
        await outFile.write(new Uint8Array(buffer));
        return 'elevenlabs';
      }
    } catch {}
  }

  Speech.stop();
  Speech.speak(clean.slice(0, 1500), {
    language: 'en-IN',
    pitch: 0.96,
    rate: 1.02,
  });
  return 'offline_tts';
}

export function stopVortexSpeech(): void {
  Speech.stop();
}
