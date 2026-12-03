import * as Clipboard from 'expo-clipboard';
import { NativeModules } from 'react-native';
import { memoryGovernor } from './vortexMemoryGovernor';

export type ContextProfileMode = 'BALANCED' | 'GAMING' | 'STUDY' | 'ULTRA_LIGHT_4GB';

export async function applyContextProfile(mode: ContextProfileMode): Promise<void> {
  if (mode === 'GAMING') {
    await memoryGovernor.releaseAllHeavyModels();
    await NativeModules.VortexBridge?.startFloatingOrb?.(true).catch(() => {});
    await NativeModules.VortexBridge?.executeShizukuCommand?.('pm trim-caches 512M').catch(() => {});
  } else if (mode === 'ULTRA_LIGHT_4GB') {
    await memoryGovernor.releaseAllHeavyModels();
    await NativeModules.VortexBridge?.executeShizukuCommand?.('pm trim-caches 1024M').catch(() => {});
  } else if (mode === 'STUDY') {
    await NativeModules.VortexBridge?.startFloatingOrb?.(false).catch(() => {});
  } else {
    await NativeModules.VortexBridge?.startFloatingOrb?.(false).catch(() => {});
  }
}

export function startClipboardErrorRadar(
  onCodeOrErrorDetected: (snippet: string) => void
): () => void {
  let lastSeen = '';
  const timer = setInterval(async () => {
    try {
      const current = await Clipboard.getStringAsync();
      if (!current || current === lastSeen || current.length < 18 || current.length > 6000) {
        return;
      }
      lastSeen = current;
      const looksLikeError = /(Error:|Exception|TypeError|SyntaxError|FAILED|segmentation fault|Traceback)/i.test(current);
      if (looksLikeError) {
        onCodeOrErrorDetected(current);
      }
    } catch {}
  }, 3500);

  return () => clearInterval(timer);
}
