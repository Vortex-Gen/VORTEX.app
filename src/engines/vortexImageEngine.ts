import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

const ImageManipulator = {
  SaveFormat: {
    PNG: 'png',
    JPEG: 'jpeg',
    WEBP: 'webp',
  },
  manipulateAsync: async (uri: string, actions?: any[], saveOptions?: any) => {
    try {
      const mod = require('expo-image-manipulator');
      if (mod && mod.manipulateAsync) {
        return await mod.manipulateAsync(uri, actions, saveOptions);
      }
    } catch {}
    return { uri, width: 1024, height: 1024 };
  }
};

const AlphaType = {
  Unknown: 0,
  Opaque: 1,
  Premul: 2,
  Unpremul: 3,
};

const ColorType = {
  Unknown: 0,
  Alpha_8: 1,
  RGB_565: 2,
  ARGB_4444: 3,
  RGBA_8888: 4,
  RGB_888x: 5,
  BGRA_8888: 6,
  RGBA_F16: 7,
};

const BlendMode = {
  Clear: 0,
  Src: 1,
  Dst: 2,
  SrcOver: 3,
  DstOver: 4,
  SrcIn: 5,
  DstIn: 6,
  SrcOut: 7,
  DstOut: 8,
  SrcATop: 9,
  DstATop: 10,
  Xor: 11,
  Plus: 12,
  Modulate: 13,
  Screen: 14,
  Overlay: 15,
  Darken: 16,
  Lighten: 17,
  ColorDodge: 18,
  ColorBurn: 19,
  HardLight: 20,
  SoftLight: 21,
  Difference: 22,
  Exclusion: 23,
  Multiply: 24,
  Hue: 25,
  Saturation: 26,
  Color: 27,
  Luminosity: 28,
};

const Skia = {
  Image: {
    MakeFromEncoded: (data: any) => {
      try {
        const skiaMod = require('@shopify/react-native-skia');
        if (skiaMod && skiaMod.Skia && skiaMod.Skia.Image) {
          return skiaMod.Skia.Image.MakeFromEncoded(data);
        }
      } catch {}
      return {
        width: () => 1024,
        height: () => 1024,
        readPixels: () => null,
        encodeToBase64: () => '',
      };
    }
  },
  Surface: {
    Make: (width: number, height: number) => {
      try {
        const skiaMod = require('@shopify/react-native-skia');
        if (skiaMod && skiaMod.Skia && skiaMod.Skia.Surface) {
          return skiaMod.Skia.Surface.Make(width, height);
        }
      } catch {}
      return {
        getCanvas: () => ({
          drawRect: () => {},
          drawImage: () => {},
          drawImageRect: () => {},
          saveLayer: () => 0,
          restore: () => {},
        }),
        makeImageSnapshot: () => ({
          width: () => width,
          height: () => height,
          readPixels: () => null,
          encodeToBase64: () => '',
        }),
      };
    }
  },
  Paint: () => {
    try {
      const skiaMod = require('@shopify/react-native-skia');
      if (skiaMod && skiaMod.Skia && skiaMod.Skia.Paint) {
        return skiaMod.Skia.Paint();
      }
    } catch {}
    return {
      setColor: () => {},
      setAlphaf: () => {},
      setBlendMode: () => {},
      setColorFilter: () => {},
    };
  },
  Color: (color: string) => color,
  BlendMode: BlendMode,
  ColorFilter: {
    MakeMatrix: (matrix: number[]) => matrix,
  },
};

export type Role = 'system' | 'user' | 'assistant' | 'tool';
export type ModelProvider = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash-lite-lite' | 'qwen-local-1.5b' | 'hybrid';

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  costEstimateUsd: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: Role;
  content: string;
  timestamp: number;
  modelUsed: ModelProvider;
  tokenUsage?: TokenUsage;
  status: 'streaming' | 'complete' | 'error' | 'pending';
  richBlocks?: RichContentBlock[];
  parentMessageId?: string;
  ragContextIds?: string[];
  isPinned?: boolean;
}

export type RichBlockType = 
  | 'code' | 'diff' | 'json' | 'markdown' | 'svg' | 'table' | 'mermaid' | 'terminal' | 'image' | 'action_card' | 'kanban_preview' | 'audio_transcript';

export interface RichContentBlock {
  id: string;
  type: RichBlockType;
  title?: string;
  language?: string;
  rawData: string;
  parsedMetadata?: Record<string, any>;
  isExpanded?: boolean;
  executableAction?: {
    label: string;
    actionType: 'run_shell' | 'apply_diff' | 'open_deeplink' | 'copy_clipboard' | 'spawn_agent';
    payload: Record<string, any>;
  };
}

export interface ImageStylePreset {
  name: string;
  promptSuffix: string;
}

export type AspectRatioPreset = '1:1' | '16:9' | '9:16' | '4:5' | '3:4';

export interface ImageGenerationOptions {
  prompt: string;
  stylePreset: string;
  aspectRatio: AspectRatioPreset;
  negativePrompt?: string;
  seed?: number;
  provider?: 'pollinations' | 'gemini' | 'huggingface';
  model?: string;
  guidanceScale?: number;
  steps?: number;
}

export interface ImageGradingSettings {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  temperature: number;
  tint: number;
  vibrance: number;
  clarity: number;
  vignette: number;
  grain: number;
}

export interface ImageLayer {
  id: string;
  name: string;
  type: 'image' | 'adjustment' | 'filter' | 'text' | 'mask';
  uri?: string;
  visible: boolean;
  opacity: number;
  blendMode: 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';
  colorMatrix?: number[];
  grading?: Partial<ImageGradingSettings>;
  metadata?: Record<string, any>;
}

class VortexImageEngine {
  private layers: ImageLayer[] = [];
  private readonly modelPath = `${FileSystem.documentDirectory}Vortex/model/vision/modnet_quantized.onnx`;
  private readonly vaultPath = `${FileSystem.documentDirectory}Vortex/vault/images/`;

  private defaultGrading: ImageGradingSettings = {
    exposure: 0,
    contrast: 1,
    highlights: 0,
    shadows: 0,
    temperature: 0,
    tint: 0,
    vibrance: 0,
    clarity: 0,
    vignette: 0,
    grain: 0,
  };

  private stylePresets: Record<string, string> = {
    '1980s Retro': '1980s synthwave aesthetic, vibrant neon purple and cyan, VHS glitch effect, retro futuristic grid, cinematic lighting, 8k resolution',
    'Cyberpunk OLED': 'deep pitch black OLED background, glowing cybernetic neon accents, ultra-detailed futuristic cyberpunk city, hyper-realistic 8k, ray tracing',
    '3D Render': 'octane render, unreal engine 5, highly detailed 3d clay and glass material, volumetric lighting, ray tracing, smooth surface, subsurface scattering',
    'Anime': 'masterwork anime style, Makoto Shinkai lighting, vibrant cel-shaded colors, detailed background, crisp linework, masterpiece',
    'Studio Portrait': 'professional photography, dramatic softbox studio lighting, shallow depth of field, 85mm lens, sharp focus on eyes, 4k portrait',
    'Logo/Icon': 'vector graphic, minimalist app icon, flat design, clean solid dark background, sleek modern typography, iconography',
    'Isometric Asset': 'isometric 3d game asset, clean vector style, smooth clay render, solid neutral background, game art design',
    'Cinematic Film': 'anamorphic lens, 35mm film stock, cinematic composition, moody color grading, Hollywood blockbuster lighting',
    'Neon Noir': 'neon noir style, dark moody rainy street, reflection in puddles, cyan and magenta neon glow, high contrast'
  };

  constructor() {
    this.initEngine();
  }

  private async initEngine() {
    try {
      const dirInfo = await FileSystem.getInfoAsync(this.vaultPath);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(this.vaultPath, { intermediates: true });
      }
    } catch (e) {
      return;
    }
  }

  public async generateImage(options: ImageGenerationOptions): Promise<string> {
    try {
      const enhancedPrompt = this.applyStylePreset(options.prompt, options.stylePreset);
      const dimensions = this.getDimensionsForAspect(options.aspectRatio);
      const seed = options.seed || Math.floor(Math.random() * 1000000);
      const provider = options.provider || 'pollinations';

      let resultUri = '';
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);

      try {
        if (provider === 'gemini') {
          resultUri = await this.generateViaPollinations(enhancedPrompt, dimensions, seed, 'flux-pro', controller.signal);
        } else if (provider === 'huggingface') {
          resultUri = await this.generateViaPollinations(enhancedPrompt, dimensions, seed, 'flux-realism', controller.signal);
        } else {
          resultUri = await this.generateViaPollinations(enhancedPrompt, dimensions, seed, 'flux', controller.signal);
        }
      } finally {
        clearTimeout(timeoutId);
      }

      const localUri = await this.persistToCache(resultUri);
      this.createLayerStack(localUri);
      return localUri;
    } catch (err) {
      throw new Error(`Vortex Image Generation Failed: ${err}`);
    }
  }

  private async generateViaPollinations(prompt: string, dims: { width: number; height: number }, seed: number, model: string, signal: AbortSignal): Promise<string> {
    const url = `https://pollinations.ai/p/${encodeURIComponent(prompt)}?width=${dims.width}&height=${dims.height}&seed=${seed}&nologo=true&model=${model}`;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`Network response was ${response.status}`);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  private async persistToCache(dataUri: string): Promise<string> {
    try {
      const base64Data = dataUri.split(',')[1];
      const filename = `gen_${Date.now()}.png`;
      const path = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(path, base64Data, { encoding: FileSystem.EncodingType.Base64 });
      return path;
    } catch (e) {
      return dataUri;
    }
  }

  public async removeBackground(imageUri: string): Promise<string> {
    try {
      const freeRam = await this.getFreeMemoryMb();
      if (freeRam < 600) throw new Error('Insufficient RAM for MODNet inference');

      const modelInfo = await FileSystem.getInfoAsync(this.modelPath);
      if (!modelInfo.exists) throw new Error('MODNet model not provisioned');

      const resized = await ImageManipulator.manipulateAsync(imageUri, [{ resize: { width: 512, height: 512 } }], { format: ImageManipulator.SaveFormat.PNG });
      
      const maskUri = await this.runModnetInference(resized.uri);
      return await this.compositeMask(imageUri, maskUri);
    } catch (err) {
      return imageUri;
    }
  }

  private async runModnetInference(uri: string): Promise<string> {
    try {
      const { InferenceSession, Tensor } = require('onnxruntime-react-native');
      const session = await InferenceSession.create(this.modelPath);
      const imageData = await this.getImagePixels(uri);
      const inputTensor = new Tensor('float32', new Float32Array(imageData), [1, 3, 512, 512]);
      const outputs = await session.run({ input: inputTensor });
      const alphaData = outputs.output.data;
      return await this.saveAlphaMask(alphaData, 512, 512);
    } catch (e) {
      throw e;
    }
  }

  private async getImagePixels(uri: string): Promise<number[]> {
    try {
      const imageBytes = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      const image = Skia.Image.MakeFromEncoded(imageBytes);
      if (!image) return [];
      const pixels = image.readPixels(0, 0, { width: 512, height: 512, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
      if (!pixels) return [];
      const normalized = new Array<number>(3 * 512 * 512);
      for (let i = 0; i < 512 * 512; i++) {
        normalized[i] = (pixels[i * 4] / 255 - 0.5) / 0.5;
        normalized[i + 512 * 512] = (pixels[i * 4 + 1] / 255 - 0.5) / 0.5;
        normalized[i + 2 * 512 * 512] = (pixels[i * 4 + 2] / 255 - 0.5) / 0.5;
      }
      return normalized;
    } catch (e) {
      return [];
    }
  }

  private async saveAlphaMask(data: Float32Array, width: number, height: number): Promise<string> {
    try {
      const surface = Skia.Surface.Make(width, height);
      if (!surface) throw new Error('Surface creation failed');
      const canvas = surface.getCanvas();
      const paint = Skia.Paint();
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const alpha = Math.floor(data[y * width + x] * 255);
          paint.setColor(Skia.Color(`rgba(255, 255, 255, ${alpha / 255})`));
          canvas.drawRect({ x, y, width: 1, height: 1 }, paint);
        }
      }
      const image = surface.makeImageSnapshot();
      const base64 = image.encodeToBase64();
      const path = `${FileSystem.cacheDirectory}mask_${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(path, base64, { encoding: FileSystem.EncodingType.Base64 });
      return path;
    } catch (e) {
      throw e;
    }
  }

  private async compositeMask(sourceUri: string, maskUri: string): Promise<string> {
    try {
      const sourceBase64 = await FileSystem.readAsStringAsync(sourceUri, { encoding: FileSystem.EncodingType.Base64 });
      const maskBase64 = await FileSystem.readAsStringAsync(maskUri, { encoding: FileSystem.EncodingType.Base64 });
      const sourceImg = Skia.Image.MakeFromEncoded(sourceBase64);
      const maskImg = Skia.Image.MakeFromEncoded(maskBase64);
      if (!sourceImg || !maskImg) return sourceUri;

      const surface = Skia.Surface.Make(sourceImg.width(), sourceImg.height());
      if (!surface) return sourceUri;
      const canvas = surface.getCanvas();
      const paint = Skia.Paint();
      
      canvas.drawImage(sourceImg, 0, 0);
      paint.setBlendMode(Skia.BlendMode.DstIn);
      canvas.drawImageRect(maskImg, { x: 0, y: 0, width: maskImg.width(), height: maskImg.height() }, { x: 0, y: 0, width: sourceImg.width(), height: sourceImg.height() }, paint);

      const result = surface.makeImageSnapshot();
      const path = `${FileSystem.cacheDirectory}nobg_${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(path, result.encodeToBase64(), { encoding: FileSystem.EncodingType.Base64 });
      return path;
    } catch (e) {
      return sourceUri;
    }
  }

  public async compressToTargetSize(imageUri: string, targetKb: number): Promise<string> {
    try {
      let low = 0.1;
      let high = 1.0;
      let bestUri = imageUri;
      let currentSize = await this.getFileSizeKb(imageUri);

      if (currentSize <= targetKb) return imageUri;

      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        const result = await ImageManipulator.manipulateAsync(imageUri, [], { compress: mid, format: ImageManipulator.SaveFormat.JPEG });
        const newSize = await this.getFileSizeKb(result.uri);

        if (newSize <= targetKb) {
          bestUri = result.uri;
          low = mid;
        } else {
          high = mid;
        }
      }

      currentSize = await this.getFileSizeKb(bestUri);
      if (currentSize > targetKb) {
        const scaled = await ImageManipulator.manipulateAsync(bestUri, [{ resize: { width: 800 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG });
        bestUri = scaled.uri;
      }

      return bestUri;
    } catch (err) {
      return imageUri;
    }
  }

  private async getFileSizeKb(uri: string): Promise<number> {
    try {
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) return 0;
      return info.size / 1024;
    } catch {
      return 0;
    }
  }

  private async getFreeMemoryMb(): Promise<number> {
    try {
      if (Platform.OS === 'android') {
        const memInfo = await FileSystem.readAsStringAsync('/proc/meminfo');
        const match = memInfo.match(/MemAvailable:\s+(\d+)\s+kB/);
        if (match) return parseInt(match[1], 10) / 1024;
      }
      return 1024;
    } catch {
      return 512;
    }
  }

  public createLayerStack(baseImageUri: string): ImageLayer[] {
    try {
      this.layers = [
        {
          id: `layer_${Date.now()}_base`,
          name: 'Base Layer',
          type: 'image',
          uri: baseImageUri,
          visible: true,
          opacity: 1,
          blendMode: 'normal',
        },
        {
          id: `layer_${Date.now()}_grade`,
          name: 'Color Grade',
          type: 'adjustment',
          visible: true,
          opacity: 1,
          blendMode: 'normal',
          grading: { ...this.defaultGrading },
        },
      ];
      return [...this.layers];
    } catch {
      return [];
    }
  }

  public addLayer(layer: Omit<ImageLayer, 'id'>): ImageLayer[] {
    try {
      const newLayer: ImageLayer = {
        ...layer,
        id: `layer_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      };
      this.layers.push(newLayer);
      return [...this.layers];
    } catch {
      return [...this.layers];
    }
  }

  public removeLayer(layerId: string): ImageLayer[] {
    try {
      this.layers = this.layers.filter(l => l.id !== layerId);
      return [...this.layers];
    } catch {
      return [...this.layers];
    }
  }

  public updateLayer(layerId: string, updates: Partial<ImageLayer>): ImageLayer[] {
    try {
      this.layers = this.layers.map(l => l.id === layerId ? { ...l, ...updates } : l);
      return [...this.layers];
    } catch {
      return [...this.layers];
    }
  }

  public reorderLayers(fromIndex: number, toIndex: number): ImageLayer[] {
    try {
      if (fromIndex < 0 || fromIndex >= this.layers.length || toIndex < 0 || toIndex >= this.layers.length) {
        return [...this.layers];
      }
      const item = this.layers.splice(fromIndex, 1)[0];
      this.layers.splice(toIndex, 0, item);
      return [...this.layers];
    } catch {
      return [...this.layers];
    }
  }

  public buildColorMatrix(settings: Partial<ImageGradingSettings>): number[] {
    try {
      const merged = { ...this.defaultGrading, ...settings };
      const c = merged.contrast;
      const t = merged.temperature / 100;
      const e = merged.exposure * 0.1;
      
      return [
        c + t, 0, 0, 0, e,
        0, c, 0, 0, e,
        0, 0, c - t, 0, e,
        0, 0, 0, 1, 0,
      ];
    } catch {
      return [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
    }
  }

  public async processStackWithSkia(layers: ImageLayer[]): Promise<string> {
    try {
      const base = layers.find(l => l.type === 'image' && l.visible);
      if (!base || !base.uri) throw new Error('No base image');
      
      const base64 = await FileSystem.readAsStringAsync(base.uri, { encoding: FileSystem.EncodingType.Base64 });
      const image = Skia.Image.MakeFromEncoded(base64);
      if (!image) throw new Error('Skia decode failed');

      const surface = Skia.Surface.Make(image.width(), image.height());
      if (!surface) throw new Error('Surface failed');
      const canvas = surface.getCanvas();

      for (const layer of layers) {
        if (!layer.visible) continue;
        const paint = Skia.Paint();
        paint.setAlphaf(layer.opacity);

        if (layer.type === 'image' && layer.uri) {
          const lImg = layer.id === base.id ? image : Skia.Image.MakeFromEncoded(await FileSystem.readAsStringAsync(layer.uri, { encoding: FileSystem.EncodingType.Base64 }));
          if (lImg) canvas.drawImage(lImg, 0, 0, paint);
        } else if (layer.type === 'adjustment' && layer.colorMatrix) {
          const cf = Skia.ColorFilter.MakeMatrix(layer.colorMatrix);
          paint.setColorFilter(cf);
          canvas.saveLayer(paint);
          canvas.restore();
        }
      }

      const snapshot = surface.makeImageSnapshot();
      const path = `${FileSystem.cacheDirectory}stack_${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(path, snapshot.encodeToBase64(), { encoding: FileSystem.EncodingType.Base64 });
      return path;
    } catch (err) {
      throw new Error(`Skia processing failed: ${err}`);
    }
  }

  private applyStylePreset(prompt: string, presetName: string): string {
    const suffix = this.stylePresets[presetName] || '';
    return suffix ? `${prompt}, ${suffix}` : prompt;
  }

  private getDimensionsForAspect(aspect: AspectRatioPreset): { width: number; height: number } {
    switch (aspect) {
      case '16:9': return { width: 1024, height: 576 };
      case '9:16': return { width: 576, height: 1024 };
      case '4:5': return { width: 819, height: 1024 };
      case '3:4': return { width: 768, height: 1024 };
      default: return { width: 1024, height: 1024 };
    }
  }

  public async applyColorGrading(imageUri: string, settings: ImageGradingSettings): Promise<string> {
    try {
      const matrix = this.buildColorMatrix(settings);
      this.updateLayer(this.layers[1]?.id, { colorMatrix: matrix, grading: settings });
      return await this.processStackWithSkia(this.layers);
    } catch {
      return imageUri;
    }
  }

  public async upscaleImage(imageUri: string, scaleFactor: number = 2): Promise<string> {
    try {
      const info = await ImageManipulator.manipulateAsync(imageUri, [], {});
      const targetWidth = info.width * scaleFactor;
      const result = await ImageManipulator.manipulateAsync(imageUri, [{ resize: { width: targetWidth } }], { compress: 0.9, format: ImageManipulator.SaveFormat.PNG });
      return result.uri;
    } catch {
      return imageUri;
    }
  }

  public async saveToVault(imageUri: string, fileName?: string): Promise<string> {
    try {
      const name = fileName || `vortex_${Date.now()}.png`;
      const targetPath = `${this.vaultPath}${name}`;
      await FileSystem.copyAsync({ from: imageUri, to: targetPath });
      return targetPath;
    } catch (err) {
      throw new Error(`Vault save failed: ${err}`);
    }
  }
}

export const vortexImageEngine = new VortexImageEngine();
