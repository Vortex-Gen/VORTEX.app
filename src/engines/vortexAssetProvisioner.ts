import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';

export const EXTERNAL_VORTEX_DIR = Platform.OS === 'android' 
  ? 'file:///storage/emulated/0/Vortex/' 
  : FileSystem.documentDirectory + 'Vortex/';

export const FALLBACK_VORTEX_DIR = FileSystem.documentDirectory + 'Vortex/';

export async function resolveActiveVortexDirectory(): Promise<string> {
  try {
    if (Platform.OS === 'android') {
      const externalTestDir = EXTERNAL_VORTEX_DIR + 'test_access/';
      await FileSystem.makeDirectoryAsync(externalTestDir, { intermediates: true });
      await FileSystem.deleteAsync(externalTestDir, { idempotent: true });
      return EXTERNAL_VORTEX_DIR;
    }
  } catch {
    try {
      const fallbackTestDir = FALLBACK_VORTEX_DIR + 'test_access/';
      await FileSystem.makeDirectoryAsync(fallbackTestDir, { intermediates: true });
      await FileSystem.deleteAsync(fallbackTestDir, { idempotent: true });
      return FALLBACK_VORTEX_DIR;
    } catch {}
  }
  return FALLBACK_VORTEX_DIR;
}

export const ASSET_MANIFEST = {
  ggufModel: {
    path: 'model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf',
    url: 'https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf',
    label: 'LLM Core'
  },
  wakewordModel: {
    path: 'model/wakeword/sherpa-onnx-kws.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2',
    label: 'Wake Word Engine'
  },
  sttModel: {
    path: 'model/stt/tokens.txt',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2',
    label: 'Speech-to-Text'
  },
  ttsModel: {
    path: 'model/tts/vits-piper-en_US.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium.tar.bz2',
    label: 'Text-to-Speech'
  },
  embeddingsModel: {
    path: 'model/embeddings/model_quantized.onnx',
    url: 'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/onnx/model_quantized.onnx',
    label: 'Vector Embeddings'
  },
  visionModel: {
    path: 'model/vision/modnet_quantized.onnx',
    url: 'https://huggingface.co/Xenova/modnet/resolve/main/onnx/model_quantized.onnx',
    label: 'Vision Processor'
  },
  fonts: [
    { name: 'JetBrainsMono.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf' },
    { name: 'SpaceGrotesk.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf' },
    { name: 'Inter.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf' },
    { name: 'FiraCode.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/firacode/FiraCode%5Bwght%5D.ttf' },
    { name: 'Orbitron.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/orbitron/Orbitron%5Bwght%5D.ttf' },
    { name: 'Cinzel.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/cinzel/Cinzel%5Bwght%5D.ttf' },
    { name: 'PlayfairDisplay.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf' },
    { name: 'BebasNeue.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/bebasneue/BebasNeue-Regular.ttf' },
    { name: 'Syne.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/syne/Syne%5Bwght%5D.ttf' },
    { name: 'Rajdhani.ttf', url: 'https://github.com/google/fonts/raw/main/ofl/rajdhani/Rajdhani-SemiBold.ttf' }
  ]
};

async function ensureDirectoryExists(path: string): Promise<string> {
  try {
    const activeDir = await resolveActiveVortexDirectory();
    const targetPath = activeDir + path.replace(EXTERNAL_VORTEX_DIR, '');
    const info = await FileSystem.getInfoAsync(targetPath);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(targetPath, { intermediates: true });
    }
    return targetPath;
  } catch (error) {
    const fallbackPath = FALLBACK_VORTEX_DIR + path.replace(EXTERNAL_VORTEX_DIR, '');
    const fInfo = await FileSystem.getInfoAsync(fallbackPath);
    if (!fInfo.exists) {
      await FileSystem.makeDirectoryAsync(fallbackPath, { intermediates: true });
    }
    return fallbackPath;
  }
}

async function downloadAssetWithProgress(
  url: string, 
  dest: string, 
  label: string, 
  onProgress: (msg: string, progress: number) => void,
  baseProgress: number,
  weight: number
): Promise<void> {
  const maxRetries = 3;
  let attempt = 0;
  let success = false;

  while (attempt < maxRetries && !success) {
    try {
      attempt++;
      const callback = (downloadProgress: FileSystem.DownloadProgressData) => {
        if (downloadProgress.totalBytesExpectedToWrite > 0) {
          const progress = downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite;
          const totalProgress = baseProgress + (progress * weight);
          onProgress(`Downloading ${label} (${attempt}/${maxRetries}): ${Math.round(progress * 100)}%`, totalProgress);
        }
      };

      const downloadResumable = FileSystem.createDownloadResumable(url, dest, {}, callback);
      const result = await downloadResumable.downloadAsync();
      if (result && result.status === 200) {
        success = true;
      } else {
        throw new Error(`HTTP Status ${result?.status} for ${label}`);
      }
    } catch (e) {
      if (attempt >= maxRetries) {
        throw e;
      }
      await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
    }
  }
}

export async function verifyAndProvisionAssets(onProgress?: (msg: string, progress: number) => void): Promise<boolean> {
  try {
    if (onProgress) onProgress('Initializing Vortex File System...', 0.05);
    
    const activeDir = await resolveActiveVortexDirectory();
    
    await ensureDirectoryExists(activeDir);
    await ensureDirectoryExists(activeDir + 'model/');
    await ensureDirectoryExists(activeDir + 'model/wakeword/');
    await ensureDirectoryExists(activeDir + 'model/stt/');
    await ensureDirectoryExists(activeDir + 'model/tts/');
    await ensureDirectoryExists(activeDir + 'model/embeddings/');
    await ensureDirectoryExists(activeDir + 'model/vision/');
    await ensureDirectoryExists(activeDir + 'assets/fonts/');

    const modelKeys = Object.keys(ASSET_MANIFEST).filter(k => k !== 'fonts');
    const totalAssets = modelKeys.length + ASSET_MANIFEST.fonts.length;
    const weightPerAsset = 0.9 / totalAssets;
    let currentProgress = 0.1;

    for (const key of modelKeys) {
      const asset = (ASSET_MANIFEST as any)[key];
      const fullPath = activeDir + asset.path;
      const fileInfo = await FileSystem.getInfoAsync(fullPath);

      if (!fileInfo.exists || (fileInfo.size !== null && fileInfo.size < 1024)) {
        if (onProgress) onProgress(`Provisioning ${asset.label}...`, currentProgress);
        await downloadAssetWithProgress(
          asset.url, 
          fullPath, 
          asset.label, 
          onProgress || (() => {}), 
          currentProgress, 
          weightPerAsset
        );
      } else {
        if (onProgress) onProgress(`Verified ${asset.label}`, currentProgress + weightPerAsset);
      }
      currentProgress += weightPerAsset;
    }

    for (const font of ASSET_MANIFEST.fonts) {
      const fontPath = activeDir + 'assets/fonts/' + font.name;
      const fontInfo = await FileSystem.getInfoAsync(fontPath);

      if (!fontInfo.exists || (fontInfo.size !== null && fontInfo.size < 512)) {
        if (onProgress) onProgress(`Provisioning Font: ${font.name}...`, currentProgress);
        await downloadAssetWithProgress(
          font.url,
          fontPath,
          font.name,
          onProgress || (() => {}),
          currentProgress,
          weightPerAsset
        );
      } else {
        if (onProgress) onProgress(`Verified Font: ${font.name}`, currentProgress + weightPerAsset);
      }
      currentProgress += weightPerAsset;
    }

    if (onProgress) onProgress('Vortex Asset Vault Synchronized.', 1.0);
    return true;
  } catch (error) {
    if (onProgress) onProgress(`Provisioning Error: ${error instanceof Error ? error.message : 'Unknown'}`, -1);
    return false;
  }
}

export async function getLocalAssetPath(assetKey: keyof typeof ASSET_MANIFEST): Promise<string | null> {
  try {
    if (assetKey === 'fonts') return null;
    const activeDir = await resolveActiveVortexDirectory();
    const asset = ASSET_MANIFEST[assetKey];
    const fullPath = activeDir + asset.path;
    const info = await FileSystem.getInfoAsync(fullPath);
    return info.exists ? fullPath : null;
  } catch {
    return null;
  }
}

export async function cleanupOrphanedAssets(): Promise<void> {
  try {
    const activeDir = await resolveActiveVortexDirectory();
    const modelDir = activeDir + 'model/';
    const dirContent = await FileSystem.readDirectoryAsync(modelDir);
    const manifestPaths = Object.values(ASSET_MANIFEST)
      .filter(v => 'path' in v)
      .map(v => (v as any).path.replace('model/', ''));

    for (const file of dirContent) {
      if (!manifestPaths.includes(file) && file !== 'wakeword' && file !== 'stt' && file !== 'tts' && file !== 'embeddings' && file !== 'vision') {
        await FileSystem.deleteAsync(modelDir + file, { idempotent: true });
      }
    }
  } catch {}
}

export async function getVaultStorageMetrics(): Promise<{ used: number; free: number; total: number }> {
  try {
    const activeDir = await resolveActiveVortexDirectory();
    const info = await FileSystem.getFreeDiskStorageAsync();
    const vortexInfo = await FileSystem.getInfoAsync(activeDir);
    
    let usedSize = 0;
    if (vortexInfo.exists && vortexInfo.isDirectory) {
      const calculateSize = async (dir: string) => {
        try {
          const files = await FileSystem.readDirectoryAsync(dir);
          for (const file of files) {
            const fInfo = await FileSystem.getInfoAsync(dir + file);
            if (fInfo.exists) {
              if (fInfo.isDirectory) {
                await calculateSize(dir + file + '/');
              } else {
                usedSize += fInfo.size || 0;
              }
            }
          }
        } catch {}
      };
      await calculateSize(activeDir);
    }

    return {
      used: usedSize,
      free: info,
      total: usedSize + info
    };
  } catch {
    return { used: 0, free: 1000000000, total: 2000000000 };
  }
}

export async function validateAssetIntegrity(assetKey: keyof typeof ASSET_MANIFEST): Promise<boolean> {
  try {
    if (assetKey === 'fonts') return true;
    const activeDir = await resolveActiveVortexDirectory();
    const asset = ASSET_MANIFEST[assetKey];
    const fullPath = activeDir + asset.path;
    const info = await FileSystem.getInfoAsync(fullPath);
    
    if (!info.exists || info.isDirectory) return false;
    if (info.size && info.size < 1024) return false;
    
    return true;
  } catch {
    return false;
  }
}

export async function getVortexInternalUri(relativePath: string): Promise<string> {
  const activeDir = await resolveActiveVortexDirectory();
  return activeDir + relativePath;
}

export async function exportVortexLogs(): Promise<string | null> {
  try {
    const activeDir = await resolveActiveVortexDirectory();
    const logPath = activeDir + 'vortex_session.log';
    const info = await FileSystem.getInfoAsync(logPath);
    return info.exists ? logPath : null;
  } catch {
    return null;
  }
}

export async function migrateVortexStorageToFallback(): Promise<boolean> {
  try {
    const externalDir = EXTERNAL_VORTEX_DIR;
    const fallbackDir = FALLBACK_VORTEX_DIR;
    
    const extInfo = await FileSystem.getInfoAsync(externalDir);
    if (!extInfo.exists) return true;
    
    const fbInfo = await FileSystem.getInfoAsync(fallbackDir);
    if (!fbInfo.exists) {
      await FileSystem.makeDirectoryAsync(fallbackDir, { intermediates: true });
    }

    const migrateRecursive = async (src: string, dest: string) => {
      const items = await FileSystem.readDirectoryAsync(src);
      for (const item of items) {
        const srcPath = src + item;
        const destPath = dest + item;
        const info = await FileSystem.getInfoAsync(srcPath);
        if (info.exists) {
          if (info.isDirectory) {
            const subInfo = await FileSystem.getInfoAsync(destPath);
            if (!subInfo.exists) {
              await FileSystem.makeDirectoryAsync(destPath, { intermediates: true });
            }
            await migrateRecursive(srcPath + '/', destPath + '/');
          } else {
            await FileSystem.copyAsync({ from: srcPath, to: destPath });
          }
        }
      }
    };

    await migrateRecursive(externalDir, fallbackDir);
    return true;
  } catch {
    return false;
  }
}

export async function verifyActiveStorageHealth(): Promise<{ isHealthy: boolean; activePath: string; freeSpaceBytes: number }> {
  try {
    const activePath = await resolveActiveVortexDirectory();
    const freeSpace = await FileSystem.getFreeDiskStorageAsync();
    const testFilePath = activePath + 'health_probe.tmp';
    
    await FileSystem.writeAsStringAsync(testFilePath, 'OK');
    const readBack = await FileSystem.readAsStringAsync(testFilePath);
    await FileSystem.deleteAsync(testFilePath, { idempotent: true });

    return {
      isHealthy: readBack === 'OK',
      activePath,
      freeSpaceBytes: freeSpace
    };
  } catch {
    return {
      isHealthy: false,
      activePath: FALLBACK_VORTEX_DIR,
      freeSpaceBytes: 500000000
    };
  }
}
