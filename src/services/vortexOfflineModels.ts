import { NativeModules } from 'react-native';
import { getVortexAssetInventory, provisionVortexLocalAssets } from './vortexAssetProvisioner';

let llamaContext: any = null;
const onnxSessionCache: Record<string, any> = {};

export async function ensureLocalGgufLoaded(): Promise<any | null> {
  if (llamaContext) return llamaContext;

  const bridge = NativeModules.VortexBridge;
  if (bridge && bridge.canLoadHeavyModel) {
    const safeToLoad: boolean = await bridge.canLoadHeavyModel(1200);
    if (!safeToLoad) {
      if (bridge.runTurboSweep) await bridge.runTurboSweep();
      const recheck: boolean = await bridge.canLoadHeavyModel(1150);
      if (!recheck) return null;
    }
  }

  let inv = getVortexAssetInventory();
  if (!inv) inv = await provisionVortexLocalAssets();
  if (!inv.primaryGgufPath) return null;

  try {
    const llamaModule = require('llama.rn');
    if (!llamaModule || !llamaModule.initLlama) return null;
    llamaContext = await llamaModule.initLlama({
      model: inv.primaryGgufPath,
      use_mlock: false,
      n_ctx: 2048,
      n_batch: 256,
      n_threads: 4,
    });
    return llamaContext;
  } catch {
    llamaContext = null;
    return null;
  }
}

export async function runLocalGgufCompletion(
  systemPrompt: string,
  userPrompt: string,
  onToken?: (token: string) => void
): Promise<string> {
  const ctx = await ensureLocalGgufLoaded();
  if (!ctx) {
    throw new Error('OFFLINE_GGUF_UNAVAILABLE_OR_LOW_RAM');
  }

  const formattedPrompt = `<|im_start|>system\n${systemPrompt}<|im_end|>\n<|im_start|>user\n${userPrompt}<|im_end|>\n<|im_start|>assistant\n`;
  let accumulated = '';

  const res = await ctx.completion(
    {
      prompt: formattedPrompt,
      n_predict: 768,
      temperature: 0.35,
      stop: ['<|im_end|>', '<|endoftext|>'],
    },
    (data: { token?: string }) => {
      if (data && data.token) {
        accumulated += data.token;
        if (onToken) onToken(data.token);
      }
    }
  );

  return (res && res.text ? res.text : accumulated).trim();
}

export async function releaseLocalGguf(): Promise<void> {
  if (llamaContext && llamaContext.release) {
    try {
      await llamaContext.release();
    } catch {}
  }
  llamaContext = null;
}

export async function getOnnxSession(
  domain: 'embeddings' | 'vision' | 'stt' | 'tts' | 'wakeword'
): Promise<any | null> {
  if (onnxSessionCache[domain]) return onnxSessionCache[domain];

  let inv = getVortexAssetInventory();
  if (!inv) inv = await provisionVortexLocalAssets();

  const pathMap: Record<typeof domain, string | null> = {
    embeddings: inv.primaryEmbeddingOnnx,
    vision: inv.primaryVisionOnnx,
    stt: inv.primarySttOnnx,
    tts: inv.primaryTtsOnnx,
    wakeword: inv.primaryWakewordOnnx,
  };

  const targetPath = pathMap[domain];
  if (!targetPath) return null;

  try {
    const ort = require('onnxruntime-react-native');
    if (!ort || !ort.InferenceSession) return null;
    const session = await ort.InferenceSession.create(targetPath);
    onnxSessionCache[domain] = session;
    return session;
  } catch {
    return null;
  }
}
