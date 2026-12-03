import * as FileSystem from 'expo-file-system';
import * as Font from 'expo-font';
import { NativeModules, Platform } from 'react-native';

export interface VortexAssetManifest {
  baseDir: string;
  usingExternalStorage: boolean;
  qwenModelPath: string | null;
  qwenSizeBytes: number;
  wakewordDir: string;
  wakewordFiles: {
    encoder: string | null;
    decoder: string | null;
    joiner: string | null;
    tokens: string | null;
    keywords: string | null;
    ready: boolean;
  };
  sttDir: string;
  sttFiles: {
    encoder: string | null;
    decoder: string | null;
    joiner: string | null;
    tokens: string | null;
    ready: boolean;
  };
  ttsDir: string;
  ttsFiles: {
    model: string | null;
    tokens: string | null;
    dataDir: string | null;
    ready: boolean;
  };
  embeddingsDir: string;
  embeddingsFiles: {
    model: string | null;
    tokenizer: string | null;
    ready: boolean;
  };
  visionModelPath: string | null;
  fontsDir: string;
  fonts: Record<string, string>;
  loadedFontFamilies: string[];
}

const EXTERNAL_ROOT = 'file:///storage/emulated/0/Vortex/';
const IGNORED_FILES = new Set(['VORTEX-Release-APK.zip']);

async function safeReadDir(dirUri: string): Promise<string[]> {
  try {
    const info = await FileSystem.getInfoAsync(dirUri);
    if (!info.exists || !info.isDirectory) return [];
    const entries = await FileSystem.readDirectoryAsync(dirUri);
    return entries.filter((name) => !IGNORED_FILES.has(name) && !name.endsWith('.zip'));
  } catch {
    return [];
  }
}

async function resolveBaseVortexDir(): Promise<{ uri: string; external: boolean }> {
  if (Platform.OS === 'android') {
    try {
      const extInfo = await FileSystem.getInfoAsync(EXTERNAL_ROOT);
      if (extInfo.exists && extInfo.isDirectory) {
        return { uri: EXTERNAL_ROOT, external: true };
      }
      if (NativeModules.VortexBridge?.requestAllFilesAccess) {
        await NativeModules.VortexBridge.requestAllFilesAccess();
      }
      const retryInfo = await FileSystem.getInfoAsync(EXTERNAL_ROOT);
      if (retryInfo.exists && retryInfo.isDirectory) {
        return { uri: EXTERNAL_ROOT, external: true };
      }
    } catch {}
  }
  const fallback = `${FileSystem.documentDirectory || ''}Vortex/`;
  await FileSystem.makeDirectoryAsync(fallback, { intermediates: true }).catch(() => {});
  return { uri: fallback, external: false };
}

function stripFileScheme(uri: string): string {
  return uri.startsWith('file://') ? uri.slice(7) : uri;
}

export async function scanVortexAssets(): Promise<VortexAssetManifest> {
  const { uri: baseUri, external } = await resolveBaseVortexDir();
  const modelDir = `${baseUri}model/`;
  const wakewordDir = `${modelDir}wakeword/`;
  const sttDir = `${modelDir}stt/`;
  const ttsDir = `${modelDir}tts/`;
  const embeddingsDir = `${modelDir}embeddings/`;
  const visionDir = `${modelDir}vision/`;

  const fontCandidateDirs = [
    'file:///storage/emulated/0/Vortex/assets/fonts/',
    'file:///storage/emulated/0/Vortex/fonts/',
    `${FileSystem.documentDirectory || ''}Vortex/assets/fonts/`,
  ];

  const modelEntries = await safeReadDir(modelDir);
  const ggufName = modelEntries.find((f) => f.toLowerCase().endsWith('.gguf')) || null;
  let qwenModelPath: string | null = null;
  let qwenSizeBytes = 0;
  if (ggufName) {
    const info = await FileSystem.getInfoAsync(`${modelDir}${ggufName}`);
    if (info.exists && !info.isDirectory && (info.size || 0) > 100_000_000) {
      qwenModelPath = stripFileScheme(`${modelDir}${ggufName}`);
      qwenSizeBytes = info.size || 0;
    }
  }

  const kwEntries = await safeReadDir(wakewordDir);
  const kwEncoder = kwEntries.find((f) => f.includes('encoder') && f.includes('int8') && f.endsWith('.onnx')) || kwEntries.find((f) => f.includes('encoder') && f.endsWith('.onnx')) || null;
  const kwDecoder = kwEntries.find((f) => f.includes('decoder') && f.includes('int8') && f.endsWith('.onnx')) || kwEntries.find((f) => f.includes('decoder') && f.endsWith('.onnx')) || null;
  const kwJoiner = kwEntries.find((f) => f.includes('joiner') && f.includes('int8') && f.endsWith('.onnx')) || kwEntries.find((f) => f.includes('joiner') && f.endsWith('.onnx')) || null;
  const kwTokens = kwEntries.find((f) => f.includes('tokens') && f.endsWith('.txt')) || null;
  let kwKeywords = kwEntries.find((f) => f.includes('keywords') && f.endsWith('.txt')) || null;

  if (!kwKeywords) {
    const targetKeywordsUri = `${wakewordDir}keywords.txt`;
    const checkKw = await FileSystem.getInfoAsync(targetKeywordsUri);
    if (!checkKw.exists) {
      await FileSystem.writeAsStringAsync(targetKeywordsUri, '▁H EY ▁V OR T E X @HEY VORTEX\n').catch(() => {});
    }
    const checkKw2 = await FileSystem.getInfoAsync(targetKeywordsUri);
    if (checkKw2.exists) kwKeywords = 'keywords.txt';
  }

  const sttEntries = await safeReadDir(sttDir);
  const sttEncoder = sttEntries.find((f) => f.includes('encoder') && f.includes('int8') && f.endsWith('.onnx')) || sttEntries.find((f) => f.includes('encoder') && f.endsWith('.onnx')) || null;
  const sttDecoder = sttEntries.find((f) => f.includes('decoder') && f.includes('int8') && f.endsWith('.onnx')) || sttEntries.find((f) => f.includes('decoder') && f.endsWith('.onnx')) || null;
  const sttJoiner = sttEntries.find((f) => f.includes('joiner') && f.includes('int8') && f.endsWith('.onnx')) || sttEntries.find((f) => f.includes('joiner') && f.endsWith('.onnx')) || null;
  const sttTokens = sttEntries.find((f) => f.includes('tokens') && f.endsWith('.txt')) || null;

  const ttsEntries = await safeReadDir(ttsDir);
  const ttsModel = ttsEntries.find((f) => f.includes('en_US-lessac-medium') && f.endsWith('.onnx')) || ttsEntries.find((f) => f.endsWith('.onnx')) || null;
  const ttsTokens = ttsEntries.find((f) => f.includes('tokens') && f.endsWith('.txt')) || null;
  const ttsData = ttsEntries.find((f) => f.includes('espeak-ng-data') || f.includes('espeak') || f === 'data') || null;

  const embEntries = await safeReadDir(embeddingsDir);
  const embModel = embEntries.find((f) => f.endsWith('.onnx')) || null;
  const embTokenizer = embEntries.find((f) => f.endsWith('tokenizer.json')) || null;

  const visEntries = await safeReadDir(visionDir);
  const visModel = visEntries.find((f) => f.endsWith('.onnx')) || null;

  const fonts: Record<string, string> = {};
  const seenFamilies = new Set<string>();
  const fontMapToLoad: Record<string, string> = {};
  let primaryFontsDirUsed = fontCandidateDirs[0];

  for (const dirUri of fontCandidateDirs) {
    const fontEntries = await safeReadDir(dirUri);
    if (fontEntries.length > 0) {
      primaryFontsDirUsed = dirUri;
      for (const file of fontEntries) {
        const lower = file.toLowerCase();
        if (lower.endsWith('.ttf') || lower.endsWith('.otf')) {
          const rawName = file.replace(/\.(ttf|otf)$/i, '');
          const cleanKey = rawName.replace(/\[.*?\]/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (cleanKey && !seenFamilies.has(cleanKey)) {
            seenFamilies.add(cleanKey);
            const fileUri = `${dirUri}${file}`;
            fonts[cleanKey] = fileUri;
            fontMapToLoad[cleanKey] = fileUri;
          }
        }
      }
    }
  }

  if (Object.keys(fontMapToLoad).length > 0) {
    try {
      await Font.loadAsync(fontMapToLoad);
    } catch {}
  }

  const loadedFontFamilies = Array.from(seenFamilies);

  return {
    baseDir: stripFileScheme(baseUri),
    usingExternalStorage: external,
    qwenModelPath,
    qwenSizeBytes,
    wakewordDir: stripFileScheme(wakewordDir),
    wakewordFiles: {
      encoder: kwEncoder ? stripFileScheme(`${wakewordDir}${kwEncoder}`) : null,
      decoder: kwDecoder ? stripFileScheme(`${wakewordDir}${kwDecoder}`) : null,
      joiner: kwJoiner ? stripFileScheme(`${wakewordDir}${kwJoiner}`) : null,
      tokens: kwTokens ? stripFileScheme(`${wakewordDir}${kwTokens}`) : null,
      keywords: kwKeywords ? stripFileScheme(`${wakewordDir}${kwKeywords}`) : null,
      ready: Boolean(kwEncoder && kwDecoder && kwJoiner && kwTokens && kwKeywords),
    },
    sttDir: stripFileScheme(sttDir),
    sttFiles: {
      encoder: sttEncoder ? stripFileScheme(`${sttDir}${sttEncoder}`) : null,
      decoder: sttDecoder ? stripFileScheme(`${sttDir}${sttDecoder}`) : null,
      joiner: sttJoiner ? stripFileScheme(`${sttDir}${sttJoiner}`) : null,
      tokens: sttTokens ? stripFileScheme(`${sttDir}${sttTokens}`) : null,
      ready: Boolean(sttEncoder && sttDecoder && sttJoiner && sttTokens),
    },
    ttsDir: stripFileScheme(ttsDir),
    ttsFiles: {
      model: ttsModel ? stripFileScheme(`${ttsDir}${ttsModel}`) : null,
      tokens: ttsTokens ? stripFileScheme(`${ttsDir}${ttsTokens}`) : null,
      dataDir: ttsData ? stripFileScheme(`${ttsDir}${ttsData}`) : null,
      ready: Boolean(ttsModel && ttsTokens && ttsData),
    },
    embeddingsDir: stripFileScheme(embeddingsDir),
    embeddingsFiles: {
      model: embModel ? stripFileScheme(`${embeddingsDir}${embModel}`) : null,
      tokenizer: embTokenizer ? stripFileScheme(`${embeddingsDir}${embTokenizer}`) : null,
      ready: Boolean(embModel && embTokenizer),
    },
    visionModelPath: visModel ? stripFileScheme(`${visionDir}${visModel}`) : null,
    fontsDir: stripFileScheme(primaryFontsDirUsed),
    fonts,
    loadedFontFamilies,
  };
}
