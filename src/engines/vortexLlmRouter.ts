import { NativeModules } from 'react-native';
import { initLlama, LlamaContext } from 'llama.rn';
import { getVaultKeys } from './vortexBrainVault';

export type TaskTier = 'coding' | 'reasoning' | 'fast' | 'vision' | 'offline';

export interface LlmRequest {
  prompt: string;
  systemPrompt?: string;
  tier?: TaskTier;
  imageBase64?: string;
  imageMimeType?: string;
  forceOffline?: boolean;
  maxTokens?: number;
  temperature?: number;
  onToken?: (chunk: string) => void;
}

export interface LlmResponse {
  text: string;
  modelUsed: string;
  keyIndexUsed: number;
  isOffline: boolean;
  latencyMs: number;
}

const MODEL_CHAINS: Record<Exclude<TaskTier, 'offline'>, string[]> = {
  coding: [
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
    'gemma-4-31b-it',
    'gemini-3.1-flash-lite',
  ],
  reasoning: [
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemma-4-31b-it',
    'gemini-3.5-flash-lite',
    'gemma-4-26b-a4b-it',
  ],
  fast: [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.6-flash',
    'gemma-4-26b-a4b-it',
  ],
  vision: [
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
  ],
};

const keyCooldowns = new Map<string, number>();
const deadKeys = new Set<string>();
let localLlamaContext: LlamaContext | null = null;
let loadedGgufPath = '';

const DEFAULT_GGUF_PATHS = [
  '/storage/emulated/0/Vortex/model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf',
];

function isKeyAvailable(key: string): boolean {
  if (!key || key.length < 20 || deadKeys.has(key)) return false;
  const until = keyCooldowns.get(key) || 0;
  return Date.now() >= until;
}

function markKeyRateLimited(key: string, isDaily: boolean): void {
  const backoffMs = isDaily ? 15 * 60 * 1000 : 65 * 1000;
  keyCooldowns.set(key, Date.now() + backoffMs);
}

async function resolveLocalGgufPath(): Promise<string> {
  try {
    const bridge = NativeModules.VortexBridge;
    if (bridge?.scanLocalVortexAssets) {
      const scan = await bridge.scanLocalVortexAssets();
      if (scan?.ggufPath) return scan.ggufPath;
    }
  } catch {}
  return DEFAULT_GGUF_PATHS[0];
}

export async function ensureLocalGgufLoaded(): Promise<LlamaContext> {
  const path = await resolveLocalGgufPath();
  if (localLlamaContext && loadedGgufPath === path) {
    return localLlamaContext;
  }

  const bridge = NativeModules.VortexBridge;
  if (bridge?.getSystemTelemetry) {
    const stats = await bridge.getSystemTelemetry();
    if (stats?.freeRamMb && stats.freeRamMb < 1350 && bridge?.runTurboSweep) {
      await bridge.runTurboSweep();
    }
  }

  if (localLlamaContext) {
    await localLlamaContext.release();
    localLlamaContext = null;
  }

  localLlamaContext = await initLlama({
    model: path,
    use_mlock: false,
    n_ctx: 2048,
    n_threads: 4,
    n_gpu_layers: 0,
  });
  loadedGgufPath = path;
  return localLlamaContext;
}

async function runOfflineQwen(req: LlmRequest, startedAt: number): Promise<LlmResponse> {
  const ctx = await ensureLocalGgufLoaded();
  const sys = req.systemPrompt || 'You are VORTEX, a fast offline engineering and automation assistant.';
  const formatted = `<|im_start|>system\n${sys}<|im_end|>\n<|im_start|>user\n${req.prompt}<|im_end|>\n<|im_start|>assistant\n`;
  let fullText = '';

  const res = await ctx.completion(
    {
      prompt: formatted,
      n_predict: req.maxTokens || 768,
      temperature: req.temperature ?? 0.3,
      stop: ['<|im_end|>', '<|endoftext|>'],
    },
    (data) => {
      if (data?.token) {
        fullText += data.token;
        req.onToken?.(data.token);
      }
    }
  );

  const finalOut = (res?.text || fullText).trim();
  return {
    text: finalOut,
    modelUsed: 'qwen2.5-coder-1.5b-instruct-q4_k_m.gguf',
    keyIndexUsed: -1,
    isOffline: true,
    latencyMs: Date.now() - startedAt,
  };
}

async function callGeminiEndpoint(
  apiKey: string,
  model: string,
  req: LlmRequest
): Promise<string> {
  const isGemma = model.startsWith('gemma-');
  const parts: any[] = [];

  if (req.imageBase64 && !isGemma) {
    parts.push({
      inlineData: {
        mimeType: req.imageMimeType || 'image/jpeg',
        data: req.imageBase64,
      },
    });
  }

  const combinedPrompt = isGemma && req.systemPrompt
    ? `${req.systemPrompt}\n\nUser: ${req.prompt}`
    : req.prompt;
  parts.push({ text: combinedPrompt });

  const body: any = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: req.temperature ?? 0.35,
      maxOutputTokens: req.maxTokens || 4096,
    },
  };

  if (!isGemma && req.systemPrompt) {
    body.systemInstruction = { parts: [{ text: req.systemPrompt }] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 28000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errBody = await resp.text();
      const err: any = new Error(`HTTP_${resp.status}: ${errBody.slice(0, 180)}`);
      err.status = resp.status;
      err.raw = errBody;
      throw err;
    }

    const json = await resp.json();
    const text = json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new Error('EMPTY_CANDIDATE');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateVortexResponse(req: LlmRequest): Promise<LlmResponse> {
  const startedAt = Date.now();
  if (req.forceOffline) {
    return runOfflineQwen(req, startedAt);
  }

  const vault = await getVaultKeys();
  const geminiKeys = (vault.geminiKeys || []).map((k: string) => k.trim()).filter(Boolean);
  const tier = req.imageBase64 ? 'vision' : (req.tier || 'reasoning');
  const models = MODEL_CHAINS[tier];

  if (geminiKeys.length === 0) {
    return runOfflineQwen(req, startedAt);
  }

  for (const model of models) {
    for (let i = 0; i < geminiKeys.length; i++) {
      const key = geminiKeys[i];
      if (!isKeyAvailable(key)) continue;

      try {
        const text = await callGeminiEndpoint(key, model, req);
        req.onToken?.(text);
        return {
          text,
          modelUsed: model,
          keyIndexUsed: i + 1,
          isOffline: false,
          latencyMs: Date.now() - startedAt,
        };
      } catch (err: any) {
        const status = err?.status || 0;
        const raw = String(err?.raw || err?.message || '');

        if (status === 400 || status === 403) {
          if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
            deadKeys.add(key);
          }
          continue;
        }
        if (status === 429) {
          const isDaily = raw.toLowerCase().includes('perday') || raw.toLowerCase().includes('daily');
          markKeyRateLimited(key, isDaily);
          continue;
        }
        if (status === 404) {
          break;
        }
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }

  return runOfflineQwen(req, startedAt);
}

export async function generateVortexEmbedding(text: string): Promise<number[]> {
  const vault = await getVaultKeys();
  const keys = (vault.geminiKeys || []).filter(isKeyAvailable);
  for (const key of keys) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'models/gemini-embedding-001',
          content: { parts: [{ text: text.slice(0, 4000) }] },
          outputDimensionality: 64,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const values = data?.embedding?.values;
        if (Array.isArray(values) && values.length > 0) return values;
      }
    } catch {}
  }
  const vec = new Array(64).fill(0);
  for (let i = 0; i < text.length; i++) {
    vec[i % 64] = (vec[i % 64] + text.charCodeAt(i) / 255) % 1;
  }
  return vec;
}
