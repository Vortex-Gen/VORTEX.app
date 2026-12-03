import { NativeModules } from 'react-native';
import * as Font from 'expo-font';

export interface LocalFileEntry {
  name: string;
  path: string;
  uri: string;
  sizeBytes: number;
}

export interface VortexLocalInventory {
  baseExists: boolean;
  gguf: LocalFileEntry[];
  embeddings: LocalFileEntry[];
  stt: LocalFileEntry[];
  tts: LocalFileEntry[];
  vision: LocalFileEntry[];
  wakeword: LocalFileEntry[];
  fonts: LocalFileEntry[];
  loadedFontFamilies: string[];
  primaryGgufPath: string | null;
  primaryEmbeddingOnnx: string | null;
  primaryVisionOnnx: string | null;
  primarySttOnnx: string | null;
  primaryTtsOnnx: string | null;
  primaryWakewordOnnx: string | null;
}

let cachedInventory: VortexLocalInventory | null = null;

function findFirstOnnx(entries: LocalFileEntry[]): string | null {
  const match = entries.find((f) => f.name.toLowerCase().endsWith('.onnx'));
  return match ? match.path : null;
}

export async function provisionVortexLocalAssets(): Promise<VortexLocalInventory> {
  const bridge = NativeModules.VortexBridge;
  const fallback: VortexLocalInventory = {
    baseExists: false,
    gguf: [],
    embeddings: [],
    stt: [],
    tts: [],
    vision: [],
    wakeword: [],
    fonts: [],
    loadedFontFamilies: [],
    primaryGgufPath: null,
    primaryEmbeddingOnnx: null,
    primaryVisionOnnx: null,
    primarySttOnnx: null,
    primaryTtsOnnx: null,
    primaryWakewordOnnx: null,
  };

  if (!bridge || !bridge.scanVortexLocalAssets) {
    cachedInventory = fallback;
    return fallback;
  }

  try {
    const rawJson: string = await bridge.scanVortexLocalAssets();
    const parsed = JSON.parse(rawJson);

    const fontMap: Record<string, string> = {};
    const loadedFamilies: string[] = [];
    const fontFiles: LocalFileEntry[] = parsed.fonts || [];

    fontFiles.forEach((f, idx) => {
      const lower = f.name.toLowerCase();
      if (lower.endsWith('.ttf') || lower.endsWith('.otf')) {
        const cleanName = f.name.replace(/\.(ttf|otf)$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_');
        fontMap[cleanName] = f.uri;
        fontMap[`VortexFont_${idx}`] = f.uri;
        loadedFamilies.push(cleanName);
      }
    });

    if (Object.keys(fontMap).length > 0) {
      try {
        await Font.loadAsync(fontMap);
      } catch {}
    }

    const ggufList: LocalFileEntry[] = parsed.gguf || [];
    const coderModel =
      ggufList.find((g) => g.name.toLowerCase().includes('qwen')) || ggufList[0] || null;

    const inventory: VortexLocalInventory = {
      baseExists: Boolean(parsed.baseExists),
      gguf: ggufList,
      embeddings: parsed.embeddings || [],
      stt: parsed.stt || [],
      tts: parsed.tts || [],
      vision: parsed.vision || [],
      wakeword: parsed.wakeword || [],
      fonts: fontFiles,
      loadedFontFamilies: loadedFamilies,
      primaryGgufPath: coderModel ? coderModel.path : null,
      primaryEmbeddingOnnx: findFirstOnnx(parsed.embeddings || []),
      primaryVisionOnnx: findFirstOnnx(parsed.vision || []),
      primarySttOnnx: findFirstOnnx(parsed.stt || []),
      primaryTtsOnnx: findFirstOnnx(parsed.tts || []),
      primaryWakewordOnnx: findFirstOnnx(parsed.wakeword || []),
    };

    cachedInventory = inventory;
    return inventory;
  } catch {
    cachedInventory = fallback;
    return fallback;
  }
}

export function getVortexAssetInventory(): VortexLocalInventory | null {
  return cachedInventory;
}
