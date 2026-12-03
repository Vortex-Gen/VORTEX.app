import * as SecureStore from 'expo-secure-store';
import { scanVortexAssets } from './vortexAssetProvisioner';
import { memoryGovernor } from './vortexMemoryGovernor';

export interface LlmMessage {
  role: 'system' | 'user' | 'model';
  text: string;
}

export interface StreamOptions {
  messages: LlmMessage[];
  systemInstruction?: string;
  preferOffline?: boolean;
  stripCodeComments?: boolean;
  onToken: (accumulatedText: string, modelTag: string) => void;
}

const GEMINI_KEYS_STORAGE = 'vortex_gemini_api_keys_v5';
const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
let llamaContextInstance: any = null;
let keyCursor = 0;

async function releaseLlamaContext(): Promise<void> {
  if (llamaContextInstance) {
    try {
      await llamaContextInstance.release?.();
    } catch {}
    llamaContextInstance = null;
  }
}

memoryGovernor.registerReleaser('LLM_GGUF', releaseLlamaContext);

export async function getGeminiApiKeys(): Promise<string[]> {
  try {
    const raw = await SecureStore.getItemAsync(GEMINI_KEYS_STORAGE);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((k) => typeof k === 'string' && k.trim().length > 15) : [];
  } catch {
    return [];
  }
}

export async function saveGeminiApiKeys(keys: string[]): Promise<void> {
  const cleaned = keys.map((k) => k.trim()).filter((k) => k.length > 15);
  await SecureStore.setItemAsync(GEMINI_KEYS_STORAGE, JSON.stringify(cleaned));
}

export function stripCommentsFromFencedCode(markdown: string): string {
  return markdown.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_full, lang, code) => {
    const noBlockComments = code.replace(/\/\*[\s\S]*?\*\//g, '');
    const cleanedLines = noBlockComments
      .split('\n')
      .map((line: string) => {
        if (line.trim().startsWith('//')) return '';
        return line.replace(/([^:"'])\/\/.*$/, '$1').replace(/\s+$/, '');
      })
      .filter((line: string, idx: number, arr: string[]) => !(line === '' && arr[idx - 1] === ''));
    return `\`\`\`${lang}\n${cleanedLines.join('\n')}\n\`\`\``;
  });
}

function streamGeminiSseSingleAttempt(
  apiKey: string,
  modelId: string,
  messages: LlmMessage[],
  systemInstruction: string | undefined,
  onChunk: (deltaText: string) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/json');

    let processedLength = 0;
    let fullText = '';
    let gotFirstByte = false;

    const firstByteTimer = setTimeout(() => {
      if (!gotFirstByte) {
        xhr.abort();
        reject(new Error('FIRST_BYTE_TIMEOUT_6000MS'));
      }
    }, 6000);

    const parseNewSseData = (rawResponse: string) => {
      const fresh = rawResponse.slice(processedLength);
      processedLength = rawResponse.length;
      const lines = fresh.split(/\r?\n/);
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonStr);
          const parts = parsed?.candidates?.[0]?.content?.parts;
          if (Array.isArray(parts)) {
            for (const p of parts) {
              if (typeof p.text === 'string' && p.text.length > 0) {
                if (!gotFirstByte) {
                  gotFirstByte = true;
                  clearTimeout(firstByteTimer);
                }
                fullText += p.text;
                onChunk(p.text);
              }
            }
          }
        } catch {}
      }
    };

    xhr.onprogress = () => {
      parseNewSseData(xhr.responseText || '');
    };

    xhr.onload = () => {
      clearTimeout(firstByteTimer);
      parseNewSseData(xhr.responseText || '');
      if (xhr.status >= 200 && xhr.status < 300 && fullText.length > 0) {
        resolve(fullText);
      } else {
        reject(new Error(`HTTP_${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      clearTimeout(firstByteTimer);
      reject(new Error('NETWORK_ERROR'));
    };

    const contents = messages
      .filter((m) => m.role !== 'system')
      .slice(-14)
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }],
      }));

    const body: Record<string, any> = {
      contents,
      generationConfig: {
        temperature: 0.45,
        maxOutputTokens: 4096,
      },
    };
    if (systemInstruction && systemInstruction.trim().length > 0) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    xhr.send(JSON.stringify(body));
  });
}

async function runOfflineQwenGguf(
  messages: LlmMessage[],
  systemInstruction: string | undefined,
  onProgress: (accumulated: string) => void
): Promise<string> {
  const assets = await scanVortexAssets();
  if (!assets.qwenModelPath) {
    throw new Error('QWEN_GGUF_NOT_FOUND');
  }

  const slotGranted = await memoryGovernor.acquireSlot('LLM_GGUF');
  if (!slotGranted) {
    throw new Error('LOW_RAM_GUARD_BLOCKED_GGUF');
  }

  const llamaModule = require('llama.rn');
  if (!llamaContextInstance) {
    llamaContextInstance = await llamaModule.initLlama({
      model: assets.qwenModelPath,
      use_mmap: true,
      use_mlock: false,
      n_ctx: 2048,
      n_batch: 256,
      n_threads: 6,
    });
  }

  const sysPrompt = systemInstruction || 'You are VORTEX, an autonomous Android AI assistant. Be direct and concise.';
  let prompt = `<|im_start|>system\n${sysPrompt}<|im_end|>\n`;
  for (const m of messages.slice(-6)) {
    const roleTag = m.role === 'user' ? 'user' : 'assistant';
    prompt += `<|im_start|>${roleTag}\n${m.text}<|im_end|>\n`;
  }
  prompt += '<|im_start|>assistant\n';

  let accumulated = '';
  let lastEmit = 0;

  const res = await llamaContextInstance.completion(
    {
      prompt,
      n_predict: 768,
      temperature: 0.4,
      stop: ['<|im_end|>', '<|endoftext|>'],
    },
    (data: { token?: string }) => {
      if (data?.token) {
        accumulated += data.token;
        const now = Date.now();
        if (now - lastEmit >= 45) {
          lastEmit = now;
          onProgress(accumulated);
        }
      }
    }
  );

  memoryGovernor.touchSlot('LLM_GGUF');
  const finalOut = (res?.text || accumulated).trim();
  onProgress(finalOut);
  return finalOut;
}

export async function generateVortexStream(options: StreamOptions): Promise<{ text: string; modelUsed: string }> {
  const keys = await getGeminiApiKeys();
  const stripComments = options.stripCodeComments !== false;

  if (!options.preferOffline && keys.length > 0) {
    for (const modelId of GEMINI_MODELS) {
      for (let attempt = 0; attempt < keys.length; attempt++) {
        const idx = (keyCursor + attempt) % keys.length;
        const key = keys[idx];
        let rawAccumulated = '';
        let lastEmitAt = 0;

        try {
          const result = await streamGeminiSseSingleAttempt(
            key,
            modelId,
            options.messages,
            options.systemInstruction,
            (delta) => {
              rawAccumulated += delta;
              const now = Date.now();
              if (now - lastEmitAt >= 45) {
                lastEmitAt = now;
                const formatted = stripComments ? stripCommentsFromFencedCode(rawAccumulated) : rawAccumulated;
                options.onToken(formatted, modelId);
              }
            }
          );
          keyCursor = idx;
          const finalClean = stripComments ? stripCommentsFromFencedCode(result) : result;
          options.onToken(finalClean, modelId);
          return { text: finalClean, modelUsed: modelId };
        } catch {
          keyCursor = (idx + 1) % keys.length;
        }
      }
    }
  }

  const offlineText = await runOfflineQwenGguf(
    options.messages,
    options.systemInstruction,
    (acc) => {
      const formatted = stripComments ? stripCommentsFromFencedCode(acc) : acc;
      options.onToken(formatted, 'qwen2.5-coder-1.5b');
    }
  );
  const finalOffline = stripComments ? stripCommentsFromFencedCode(offlineText) : offlineText;
  options.onToken(finalOffline, 'qwen2.5-coder-1.5b');
  return { text: finalOffline, modelUsed: 'qwen2.5-coder-1.5b' };
}
