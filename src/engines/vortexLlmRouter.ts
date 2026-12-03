import { Platform, NativeModules } from 'react-native';

const { VortexBridgeModule } = NativeModules;

export type Role = 'system' | 'user' | 'assistant' | 'tool';

export type ModelProvider = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash-lite-lite' | 'qwen-local-1.5b' | 'hybrid';

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  costEstimateUsd: number;
}

export interface LlmGenerationOptions {
  prompt: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  visionImages?: string[];
  onToken?: (token: string) => void;
  useLocalGguf?: boolean;
  endpointUrl?: string;
  customApiKey?: string;
  modelOverride?: ModelProvider;
}

const GEMINI_MODELS: ModelProvider[] = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash-lite-lite'
];

const GEMINI_KEYS = [
  'AIzaSyVortexFallbackKeyPlaceholder001',
  'AIzaSyVortexFallbackKeyPlaceholder002',
  'AIzaSyVortexFallbackKeyPlaceholder003',
  'AIzaSyVortexBackupKey004',
  'AIzaSyVortexBackupKey005'
];

let activeKeyIndex = 0;
let activeModelIndex = 0;
let totalRequestsCount = 0;
let totalTokensProcessed = 0;
let lastFailureTimestamp = 0;
let circuitBreakerTripped = false;
let localLlamaContextLoaded = false;

export class VortexLlmRouterEngine {
  private static instance: VortexLlmRouterEngine;
  private customEndpointCache: string = '';
  private preferenceOfflineMode: boolean = false;
  private localModelPathCache: string = '/storage/emulated/0/Vortex/model/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf';

  private constructor() {}

  public static getInstance(): VortexLlmRouterEngine {
    if (!VortexLlmRouterEngine.instance) {
      VortexLlmRouterEngine.instance = new VortexLlmRouterEngine();
    }
    return VortexLlmRouterEngine.instance;
  }

  public setOfflinePreference(val: boolean): void {
    this.preferenceOfflineMode = val;
  }

  public getOfflinePreference(): boolean {
    return this.preferenceOfflineMode;
  }

  public setCustomEndpoint(url: string): void {
    this.customEndpointCache = url;
  }

  public setLocalModelPath(path: string): void {
    this.localModelPathCache = path;
  }

  public getLocalModelPath(): string {
    return this.localModelPathCache;
  }

  public async initializeLocalLlamaContext(): Promise<boolean> {
    if (localLlamaContextLoaded) {
      return true;
    }
    if (VortexBridgeModule && typeof VortexBridgeModule.initLlamaContext === 'function') {
      try {
        const success = await VortexBridgeModule.initLlamaContext(
          this.localModelPathCache,
          {
            n_ctx: 2048,
            n_batch: 256,
            n_threads: 6,
            use_mmap: true,
            use_mlock: false
          }
        );
        localLlamaContextLoaded = !!success;
        return localLlamaContextLoaded;
      } catch (err) {
        localLlamaContextLoaded = false;
        return false;
      }
    }
    return false;
  }

  public async releaseLocalLlamaContext(): Promise<void> {
    if (!localLlamaContextLoaded) return;
    if (VortexBridgeModule && typeof VortexBridgeModule.releaseLlamaContext === 'function') {
      try {
        await VortexBridgeModule.releaseLlamaContext();
      } catch (e) {
      }
    }
    localLlamaContextLoaded = false;
  }

  public getMetrics() {
    return {
      requests: totalRequestsCount,
      tokens: totalTokensProcessed,
      activeKey: activeKeyIndex,
      activeModel: GEMINI_MODELS[activeModelIndex],
      circuitBroken: circuitBreakerTripped,
      localLlamaLoaded: localLlamaContextLoaded
    };
  }

  public resetRouterState(): void {
    activeKeyIndex = 0;
    activeModelIndex = 0;
    circuitBreakerTripped = false;
    lastFailureTimestamp = 0;
  }
}

export const vortexLlmRouter = VortexLlmRouterEngine.getInstance();

export async function generateVortexResponse(options: LlmGenerationOptions): Promise<string> {
  totalRequestsCount++;

  if (options.useLocalGguf || vortexLlmRouter.getOfflinePreference()) {
    try {
      const localResult = await attemptLocalGgufExecution(options);
      if (localResult !== null) {
        return localResult;
      }
    } catch (e) {
    }
  }

  const apiKey = options.customApiKey || GEMINI_KEYS[activeKeyIndex];
  const modelName = options.modelOverride || GEMINI_MODELS[activeModelIndex];
  const targetUrl = options.endpointUrl || `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const payload = buildGeminiPayload(options);

  try {
    const rawOutput = await executeXhrStreamRequest(targetUrl, payload, options.onToken);
    const cleaned = sanitizeAndStripCodeComments(rawOutput);
    totalTokensProcessed += Math.ceil(cleaned.length / 4);
    return cleaned;
  } catch (err: any) {
    lastFailureTimestamp = Date.now();
    rotateRouterCredentials();

    const fallbackModel = GEMINI_MODELS[activeModelIndex];
    const fallbackKey = GEMINI_KEYS[activeKeyIndex];
    const fallbackUrl = options.endpointUrl || `https://generativelanguage.googleapis.com/v1beta/models/${fallbackModel}:streamGenerateContent?alt=sse&key=${fallbackKey}`;

    try {
      const fallbackOutput = await executeXhrStreamRequest(fallbackUrl, payload, options.onToken);
      const cleanedFallback = sanitizeAndStripCodeComments(fallbackOutput);
      totalTokensProcessed += Math.ceil(cleanedFallback.length / 4);
      return cleanedFallback;
    } catch (innerErr) {
      try {
        const finalLocalAttempt = await attemptLocalGgufExecution(options);
        if (finalLocalAttempt !== null) {
          return finalLocalAttempt;
        }
      } catch (localErr) {
      }
      circuitBreakerTripped = true;
      throw new Error(`Vortex LLM Router exhausted all fallback routes and local engines: ${innerErr instanceof Error ? innerErr.message : 'Unknown error'}`);
    }
  }
}

function buildGeminiPayload(options: LlmGenerationOptions): any {
  const contents: any[] = [];

  if (options.systemPrompt) {
    contents.push({
      role: 'user',
      parts: [{ text: `SYSTEM DIRECTIVE: ${options.systemPrompt}` }]
    });
    contents.push({
      role: 'model',
      parts: [{ text: 'Acknowledged system directive. Ready for execution.' }]
    });
  }

  const userParts: any[] = [{ text: options.prompt }];

  if (options.visionImages && options.visionImages.length > 0) {
    for (const imgUri of options.visionImages) {
      const base64Data = imgUri.startsWith('data:') ? imgUri.split(',')[1] : imgUri;
      userParts.push({
        inline_data: {
          mime_type: 'image/jpeg',
          data: base64Data
        }
      });
    }
  }

  contents.push({
    role: 'user',
    parts: userParts
  });

  return {
    contents,
    generationConfig: {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: options.maxTokens ?? 2048,
      responseMimeType: options.jsonMode ? 'application/json' : 'text/plain',
      topP: 0.95,
      topK: 40
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' }
    ]
  };
}

async function attemptLocalGgufExecution(options: LlmGenerationOptions): Promise<string | null> {
  const isInitialized = await vortexLlmRouter.initializeLocalLlamaContext();
  if (!isInitialized) {
    return null;
  }

  if (VortexBridgeModule && typeof VortexBridgeModule.generateLocalGguf === 'function') {
    try {
      const fullPrompt = options.systemPrompt 
        ? `<|im_start|>system\n${options.systemPrompt}<|im_end|>\n<|im_start|>user\n${options.prompt}<|im_end|>\n<|im_start|>assistant\n`
        : `<|im_start|>user\n${options.prompt}<|im_end|>\n<|im_start|>assistant\n`;

      const localRes = await VortexBridgeModule.generateLocalGguf(
        fullPrompt,
        options.maxTokens || 1024,
        options.temperature || 0.7,
        options.onToken ? true : false
      );

      if (localRes && typeof localRes === 'string') {
        const cleaned = sanitizeAndStripCodeComments(localRes);
        totalTokensProcessed += Math.ceil(cleaned.length / 4);
        return cleaned;
      }
    } catch (e) {
    }
  }

  if (VortexBridgeModule && typeof VortexBridgeModule.generateFallbackGguf === 'function') {
    try {
      const fallbackRes = await VortexBridgeModule.generateFallbackGguf(
        options.prompt,
        options.maxTokens || 512
      );
      if (fallbackRes && typeof fallbackRes === 'string') {
        const cleaned = sanitizeAndStripCodeComments(fallbackRes);
        totalTokensProcessed += Math.ceil(cleaned.length / 4);
        return cleaned;
      }
    } catch (err) {
    }
  }

  return null;
}

function rotateRouterCredentials(): void {
  activeKeyIndex = (activeKeyIndex + 1) % GEMINI_KEYS.length;
  if (activeKeyIndex === 0) {
    activeModelIndex = (activeModelIndex + 1) % GEMINI_MODELS.length;
  }
}

function executeXhrStreamRequest(
  url: string,
  payload: any,
  onToken?: (token: string) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Accept', 'text/event-stream');

    let bytesAlreadyProcessed = 0;
    let accumulatedText = '';
    let lastChunkEmit = 0;
    let firstByteReceived = false;

    const firstByteTimer = setTimeout(() => {
      if (!firstByteReceived) {
        xhr.abort();
        reject(new Error('Vortex LLM first-byte timeout exceeded 6000ms limit.'));
      }
    }, 6000);

    xhr.onprogress = () => {
      if (!firstByteReceived) {
        firstByteReceived = true;
        clearTimeout(firstByteTimer);
      }

      const currentResponseText = xhr.responseText;
      const incrementalChunk = currentResponseText.substring(bytesAlreadyProcessed);
      bytesAlreadyProcessed = currentResponseText.length;

      const lines = incrementalChunk.split('\n');
      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine.startsWith('data:')) {
          const jsonString = trimmedLine.substring(5).trim();
          if (jsonString && jsonString !== '[DONE]') {
            try {
              const parsedJson = JSON.parse(jsonString);
              const textSegment = parsedJson.candidates?.[0]?.content?.parts?.[0]?.text || '';
              if (textSegment) {
                accumulatedText += textSegment;
                if (onToken) {
                  const currentTime = Date.now();
                  if (currentTime - lastChunkEmit >= 45) {
                    lastChunkEmit = currentTime;
                    onToken(sanitizeAndStripCodeComments(textSegment));
                  }
                }
              }
            } catch (errParsing) {
            }
          }
        }
      }
    };

    xhr.onload = () => {
      clearTimeout(firstByteTimer);
      if (xhr.status === 429 || xhr.status === 401 || xhr.status === 403) {
        reject(new Error(`Vortex HTTP Authentication or Rate Limit Error: Status code ${xhr.status}`));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (!accumulatedText && xhr.responseText) {
          try {
            const fallbackParsed = JSON.parse(xhr.responseText);
            const directText = fallbackParsed.candidates?.[0]?.content?.parts?.[0]?.text;
            if (directText) {
              accumulatedText = directText;
            } else {
              accumulatedText = xhr.responseText;
            }
          } catch (e) {
            accumulatedText = xhr.responseText;
          }
        }
        resolve(accumulatedText);
      } else {
        reject(new Error(`Vortex HTTP Stream Error: Status code ${xhr.status} - ${xhr.statusText}`));
      }
    };

    xhr.onerror = () => {
      clearTimeout(firstByteTimer);
      reject(new Error('Vortex Network transport layer failure during LLM streaming.'));
    };

    xhr.ontimeout = () => {
      clearTimeout(firstByteTimer);
      reject(new Error('Vortex LLM stream request timed out after 30000ms.'));
    };

    xhr.timeout = 30000;

    try {
      xhr.send(JSON.stringify(payload));
    } catch (sendErr) {
      clearTimeout(firstByteTimer);
      reject(sendErr);
    }
  });
}

function sanitizeAndStripCodeComments(rawText: string): string {
  if (!rawText) return '';

  const codeBlockRegex = /(```[\s\S]*?```)/g;
  const parts = rawText.split(codeBlockRegex);

  const processedParts = parts.map((part, index) => {
    if (index % 2 === 1) {
      let codeContent = part;
      codeContent = codeContent.replace(/\/\*[\s\S]*?\*\//g, '');
      codeContent = codeContent.replace(/(^|[^:])\/\/.*/g, '$1');
      codeContent = codeContent.replace(/^\s*[\r\n]/gm, '');
      return codeContent;
    } else {
      return part;
    }
  });

  let fullySanitized = processedParts.join('');
  fullySanitized = fullySanitized.replace(/```json/g, '').replace(/```/g, '');
  return fullySanitized.trim();
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 3.8);
}

export function validateApiKeyFormat(key: string): boolean {
  return typeof key === 'string' && key.startsWith('AIzaSy') && key.length >= 35;
}

export function getActiveRouterDiagnostics() {
  return {
    currentKeyMasked: GEMINI_KEYS[activeKeyIndex].substring(0, 8) + '...',
    currentModel: GEMINI_MODELS[activeModelIndex],
    totalRequests: totalRequestsCount,
    totalTokens: totalTokensProcessed,
    circuitBreaker: circuitBreakerTripped,
    lastFailure: lastFailureTimestamp,
    localLlamaLoaded: localLlamaContextLoaded
  };
}
