import * as FileSystem from 'expo-file-system';
import { NativeModules } from 'react-native';

const MODEL_PATH = '/storage/emulated/0/Vortex/model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf';
const EMBED_MODEL_PATH = '/storage/emulated/0/Vortex/model/embeddings/';

let idleTimer: NodeJS.Timeout | null = null;
const IDLE_TIMEOUT_MS = 90000;

export async function checkLocalModelExists(): Promise<boolean> {
  try {
    const info = await FileSystem.getInfoAsync(MODEL_PATH);
    return info.exists;
  } catch {
    return false;
  }
}

export async function initLocalInferenceEngine(): Promise<boolean> {
  const exists = await checkLocalModelExists();
  if (!exists) return false;
  if (!NativeModules.VortexLlamaBridge?.initContext) {
    return false;
  }
  try {
    const success = await NativeModules.VortexLlamaBridge.initContext(
      MODEL_PATH,
      2048,
      4
    );
    scheduleIdleUnload();
    return success;
  } catch {
    return false;
  }
}

export async function runLocalInference(
  prompt: string,
  onToken?: (token: string) => void
): Promise<string> {
  const initialized = await initLocalInferenceEngine();
  if (!initialized || !NativeModules.VortexLlamaBridge?.generate) {
    throw new Error('LOCAL_MODEL_UNAVAILABLE');
  }
  scheduleIdleUnload();
  try {
    const result: string = await NativeModules.VortexLlamaBridge.generate(prompt, 1024, 0.7);
    if (onToken) {
      onToken(result);
    }
    return result;
  } catch (err: any) {
    throw new Error(`LOCAL_INFERENCE_FAILED: ${err?.message}`);
  }
}

export async function unloadLocalInferenceEngine(): Promise<void> {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  if (NativeModules.VortexLlamaBridge?.releaseContext) {
    try {
      await NativeModules.VortexLlamaBridge.releaseContext();
    } catch {}
  }
}

function scheduleIdleUnload() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    unloadLocalInferenceEngine();
  }, IDLE_TIMEOUT_MS);
}

export async function getMiniLmEmbeddings(text: string): Promise<number[]> {
  if (!NativeModules.VortexOnnxEmbeddings?.getEmbeddings) {
    return new Array(384).fill(0);
  }
  try {
    const raw: number[] = await NativeModules.VortexOnnxEmbeddings.getEmbeddings(
      EMBED_MODEL_PATH,
      text
    );
    return raw || new Array(384).fill(0);
  } catch {
    return new Array(384).fill(0);
  }
}
