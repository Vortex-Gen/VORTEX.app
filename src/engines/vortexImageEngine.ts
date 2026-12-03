import * as FileSystem from 'expo-file-system';
import { getVaultKey } from './vortexBrainVault';

export interface GeneratedImageResult {
  uri: string;
  provider: 'huggingface' | 'pollinations';
  prompt: string;
}

export async function generateVortexImage(
  prompt: string,
  width = 1024,
  height = 1024
): Promise<GeneratedImageResult> {
  const hfKey = (await getVaultKey('HUGGINGFACE_API_KEY'))?.trim();

  if (hfKey) {
    try {
      const resp = await fetch(
        'https://api-inference.huggingface.co/models/black-forest-labs/FLUX.1-schnell',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${hfKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ inputs: prompt }),
        }
      );
      if (resp.ok) {
        const blob = await resp.blob();
        const reader = new FileReader();
        const base64: string = await new Promise((resolve, reject) => {
          reader.onloadend = () => resolve(String(reader.result).split(',')[1] || '');
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        const uri = `${FileSystem.documentDirectory}vortex_img_${Date.now()}.png`;
        await FileSystem.writeAsStringAsync(uri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return { uri, provider: 'huggingface', prompt };
      }
    } catch {}
  }

  const seed = Math.floor(Math.random() * 999999);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true&model=flux`;
  const uri = `${FileSystem.documentDirectory}vortex_img_${Date.now()}.jpg`;
  const dl = await FileSystem.downloadAsync(url, uri);
  if (dl.status !== 200) {
    throw new Error(`Image generation failed (${dl.status})`);
  }
  return { uri: dl.uri, provider: 'pollinations', prompt };
}
