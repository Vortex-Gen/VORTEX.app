import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system';
import { scanVortexAssets } from './vortexAssetProvisioner';
import { memoryGovernor } from './vortexMemoryGovernor';

export interface LlmMessage {
  role: 'system' | 'user' | 'model';
  text: string;
}

export interface InlineImageInput {
  base64: string;
  mimeType: string;
}

export interface StreamOptions {
  messages: LlmMessage[];
  inlineImages?: InlineImageInput[];
  systemInstruction?: string;
  preferOffline?: boolean;
  stripCodeComments?: boolean;
  onToken: (accumulatedText: string, modelTag: string) => void;
  modelOverride?: string;
}

const GEMINI_KEYS_STORAGE = 'vortex_gemini_api_keys_v5';

export const TEXT_CODE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
  'gemini-flash-lite-latest',
  'gemini-4-hydrogen',
  'gemini-robotics-er-2-preview',
];

export const IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image',
];

export const TRANSCRIBE_MODELS = ['gemini-3.5-transcribe'];

export const TTS_MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
];

const modelCooldowns = new Map<string, number>();
const disabledModels = new Set<string>();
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

export async function getActiveBucketStats(): Promise<{ activeKeys: number; disabledModelsCount: number; cooldownsCount: number }> {
  const keys = await getGeminiApiKeys();
  return {
    activeKeys: keys.length,
    disabledModelsCount: disabledModels.size,
    cooldownsCount: modelCooldowns.size,
  };
}

function isModelUsable(key: string, modelId: string): boolean {
  const cacheKey = `${key}::${modelId}`;
  if (disabledModels.has(cacheKey)) return false;
  const cooldownEnd = modelCooldowns.get(cacheKey) || 0;
  if (Date.now() < cooldownEnd) return false;
  return true;
}

function recordModelFailure(key: string, modelId: string, status: number) {
  const cacheKey = `${key}::${modelId}`;
  const now = Date.now();
  if (status === 429) {
    modelCooldowns.set(cacheKey, now + 60_000);
  } else if (status === 503) {
    modelCooldowns.set(cacheKey, now + 25_000);
  } else if (status === 404) {
    disabledModels.add(cacheKey);
  }
}

function stripCommentsStateMachine(code: string): string {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1] || '';

    if ((inSingle || inDouble || inTemplate) && ch === '\\') {
      out += ch + next;
      i += 2;
      continue;
    }
    if (!inDouble && !inTemplate && ch === "'") {
      inSingle = !inSingle;
      out += ch;
      i++;
      continue;
    }
    if (!inSingle && !inTemplate && ch === '"') {
      inDouble = !inDouble;
      out += ch;
      i++;
      continue;
    }
    if (!inSingle && !inDouble && ch === '`') {
      inTemplate = !inTemplate;
      out += ch;
      i++;
      continue;
    }
    if (!inSingle && !inDouble && !inTemplate) {
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
          i++;
        }
        i += 2;
        continue;
      }
      if (ch === '/' && next === '/') {
        i += 2;
        while (i < code.length && code[i] !== '\n') {
          i++;
        }
        continue;
      }
    }
    out += ch;
    i++;
  }

  return out
    .split('\n')
    .map((line: string) => line.replace(/\s+$/, ''))
    .filter((line: string, idx: number, arr: string[]) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function stripCommentsFromFencedCode(markdown: string): string {
  return markdown.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_full, lang, code) => {
    return `\`\`\`${lang}\n${stripCommentsStateMachine(code)}\n\`\`\``;
  });
}

function streamGeminiSseSingleAttempt(
  apiKey: string,
  modelId: string,
  messages: LlmMessage[],
  systemInstruction: string | undefined,
  inlineImages: InlineImageInput[] | undefined,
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
        recordModelFailure(apiKey, modelId, xhr.status);
        reject(new Error(`HTTP_${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      clearTimeout(firstByteTimer);
      reject(new Error('NETWORK_ERROR'));
    };

    const filtered = messages.filter((m) => m.role !== 'system').slice(-14);
    const contents = filtered.map((m, idx) => {
      const parts: Array<Record<string, any>> = [{ text: m.text }];
      if (idx === filtered.length - 1 && m.role === 'user' && inlineImages?.length) {
        for (const img of inlineImages) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
        }
      }
      return {
        role: m.role === 'user' ? 'user' : 'model',
        parts,
      };
    });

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
      n_ctx: 1024,
      n_batch: 128,
      n_threads: 4,
      n_gpu_layers: 0,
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
  const targetModels = options.modelOverride ? [options.modelOverride] : TEXT_CODE_MODELS;

  if (!options.preferOffline && keys.length > 0) {
    for (const modelId of targetModels) {
      for (let attempt = 0; attempt < keys.length; attempt++) {
        const idx = (keyCursor + attempt) % keys.length;
        const key = keys[idx];
        if (!isModelUsable(key, modelId)) continue;

        let rawAccumulated = '';
        let lastEmitAt = 0;

        try {
          const result = await streamGeminiSseSingleAttempt(key, modelId, options.messages, options.systemInstruction, options.inlineImages, (delta) => {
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

export async function generateVortexImage(prompt: string, modelOverride?: string): Promise<string> {
  const keys = await getGeminiApiKeys();
  const model = modelOverride || IMAGE_MODELS[0];
  if (keys.length > 0) {
    for (const key of keys) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        });
        if (res.ok) {
          const data = await res.json();
          const part = data?.candidates?.[0]?.content?.parts?.[0];
          const inlineBase64 = part?.inlineData?.data;
          if (inlineBase64) {
            const cacheUri = `${FileSystem.cacheDirectory}vortex_img_${Date.now()}.png`;
            await FileSystem.writeAsStringAsync(cacheUri, inlineBase64, { encoding: FileSystem.EncodingType.Base64 });
            return cacheUri;
          }
          const fileUri = part?.fileData?.fileUri;
          if (fileUri) {
            return fileUri;
          }
        } else {
          recordModelFailure(key, model, res.status);
          if (res.status === 403 || res.status === 404 || res.status === 429) {
            break;
          }
        }
      } catch {}
    }
  }
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true`;
}

export async function transcribeVortexAudio(audioBase64: string): Promise<string> {
  const keys = await getGeminiApiKeys();
  if (keys.length > 0) {
    for (const key of keys) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent?key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: 'Transcribe this audio precisely.' },
                { inlineData: { mimeType: 'audio/wav', data: audioBase64 } }
              ]
            }]
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) return txt;
        }
      } catch {}
    }
  }
  return '';
}

export async function synthesizeVortexCloudTts(text: string): Promise<string> {
  const keys = await getGeminiApiKeys();
  if (keys.length === 0) return '';
  for (const model of TTS_MODELS) {
    for (const key of keys) {
      if (!isModelUsable(key, model)) continue;
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: `Synthesize speech: ${text}` }] }] }),
        });
        if (res.ok) {
          const data = await res.json();
          const audio = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (audio) return audio;
        } else {
          recordModelFailure(key, model, res.status);
        }
      } catch {}
    }
  }
  return '';
}
