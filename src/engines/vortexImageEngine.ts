import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { scanVortexAssets } from './vortexAssetProvisioner';
import { memoryGovernor } from './vortexMemoryGovernor';
import { Skia, AlphaType, ColorType, ImageFormat } from '@shopify/react-native-skia';

export type CropAspectRatio = 'FREE' | '1:1' | '4:5' | '16:9' | '9:16' | '3:2' | 'DOC_A4';
export type ExportImageFormat = 'jpeg' | 'webp' | 'png';

export interface TextWatermarkLayer {
  id: string;
  text: string;
  fontFamily: string;
  color: string;
  strokeColor: string;
  fontSize: number;
  xPercent: number;
  yPercent: number;
  opacity: number;
  glowRadius: number;
  rotationDeg: number;
}

export interface ImageEditState {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temperature: number;
  tint: number;
  vibrance: number;
  saturation: number;
  clarity: number;
  fade: number;
  vignette: number;
  grain: number;
  rotation: number;
  straighten: number;
  flipH: boolean;
  flipV: boolean;
  aspectRatio: CropAspectRatio;
  presetName: string;
  backdropColor: string;
  layers: TextWatermarkLayer[];
}

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  state: ImageEditState;
}

export interface BinaryImageMetadata {
  width: number;
  height: number;
  format: 'PNG' | 'JPEG' | 'WEBP' | 'UNKNOWN';
  sizeBytes: number;
  sizeKb: number;
  megapixels: number;
  aspectLabel: string;
}

export interface ImageHistogramData {
  red: number[];
  green: number[];
  blue: number[];
  luminance: number[];
  meanBrightness: number;
  dynamicRangeScore: number;
}

export interface BatchCompressionItem {
  id: string;
  sourceUri: string;
  fileName: string;
  targetKb: number;
  status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
  outputUri?: string;
  finalKb?: number;
  error?: string;
}

export const DEFAULT_EDIT_STATE: ImageEditState = {
  exposure: 0,
  contrast: 1,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  clarity: 0,
  fade: 0,
  vignette: 0,
  grain: 0,
  rotation: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  aspectRatio: 'FREE',
  presetName: 'NONE',
  backdropColor: 'TRANSPARENT',
  layers: [],
};

export const GRADING_PRESETS: Record<string, Partial<ImageEditState>> = {
  NONE: {
    exposure: 0,
    contrast: 1,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    temperature: 0,
    tint: 0,
    vibrance: 0,
    saturation: 0,
    fade: 0,
    vignette: 0,
    grain: 0,
  },
  OLED_PITCH_DARK: {
    exposure: -0.16,
    contrast: 1.34,
    highlights: -0.1,
    shadows: -0.18,
    whites: 0.08,
    blacks: -0.25,
    temperature: -0.06,
    tint: 0,
    vibrance: 0.14,
    saturation: 0.05,
    fade: 0,
    vignette: 0.48,
    grain: 0,
  },
  RETRO_1980S: {
    exposure: 0.08,
    contrast: 1.15,
    highlights: -0.12,
    shadows: 0.16,
    whites: -0.05,
    blacks: 0.14,
    temperature: 0.22,
    tint: 0.1,
    vibrance: 0.28,
    saturation: 0.12,
    fade: 0.14,
    vignette: 0.36,
    grain: 0.32,
  },
  CYBERPUNK_NEON: {
    exposure: 0.05,
    contrast: 1.28,
    highlights: 0.14,
    shadows: -0.12,
    whites: 0.18,
    blacks: -0.16,
    temperature: -0.24,
    tint: 0.32,
    vibrance: 0.45,
    saturation: 0.22,
    fade: 0.02,
    vignette: 0.34,
    grain: 0.1,
  },
  CINEMA_TEAL_ORANGE: {
    exposure: 0.02,
    contrast: 1.2,
    highlights: -0.08,
    shadows: 0.1,
    whites: 0.06,
    blacks: -0.08,
    temperature: 0.18,
    tint: -0.14,
    vibrance: 0.26,
    saturation: 0.08,
    fade: 0.04,
    vignette: 0.28,
    grain: 0.14,
  },
  KODAK_PORTRA_400: {
    exposure: 0.1,
    contrast: 1.08,
    highlights: -0.16,
    shadows: 0.18,
    whites: -0.04,
    blacks: 0.08,
    temperature: 0.14,
    tint: 0.06,
    vibrance: 0.18,
    saturation: -0.04,
    fade: 0.09,
    vignette: 0.18,
    grain: 0.2,
  },
  FUJI_VELVIA_50: {
    exposure: -0.04,
    contrast: 1.26,
    highlights: 0.06,
    shadows: -0.1,
    whites: 0.1,
    blacks: -0.12,
    temperature: -0.05,
    tint: 0.12,
    vibrance: 0.48,
    saturation: 0.28,
    fade: 0,
    vignette: 0.24,
    grain: 0.08,
  },
  NOIR_MONOCHROME: {
    exposure: 0.04,
    contrast: 1.42,
    highlights: 0.12,
    shadows: -0.2,
    whites: 0.22,
    blacks: -0.24,
    temperature: 0,
    tint: 0,
    vibrance: -1,
    saturation: -1,
    fade: 0.03,
    vignette: 0.42,
    grain: 0.26,
  },
  GOLDEN_HOUR_WARM: {
    exposure: 0.12,
    contrast: 1.12,
    highlights: -0.1,
    shadows: 0.14,
    whites: 0.05,
    blacks: 0.04,
    temperature: 0.34,
    tint: 0.08,
    vibrance: 0.24,
    saturation: 0.1,
    fade: 0.06,
    vignette: 0.22,
    grain: 0.06,
  },
  ARCTIC_BLUE_HOUR: {
    exposure: -0.08,
    contrast: 1.18,
    highlights: -0.06,
    shadows: 0.08,
    whites: 0.04,
    blacks: -0.1,
    temperature: -0.32,
    tint: -0.06,
    vibrance: 0.22,
    saturation: 0.06,
    fade: 0.05,
    vignette: 0.3,
    grain: 0.08,
  },
  MATTE_EDITORIAL: {
    exposure: 0.04,
    contrast: 0.94,
    highlights: -0.18,
    shadows: 0.2,
    whites: -0.12,
    blacks: 0.18,
    temperature: 0.06,
    tint: 0.02,
    vibrance: 0.1,
    saturation: -0.12,
    fade: 0.18,
    vignette: 0.15,
    grain: 0.12,
  },
  DOC_SCAN_CRISP: {
    exposure: 0.18,
    contrast: 1.55,
    highlights: 0.25,
    shadows: -0.25,
    whites: 0.3,
    blacks: -0.35,
    temperature: -0.04,
    tint: 0,
    vibrance: -0.4,
    saturation: -0.5,
    fade: 0,
    vignette: 0,
    grain: 0,
  },
};

export function cloneEditState(state: ImageEditState): ImageEditState {
  return {
    ...state,
    layers: state.layers.map((l) => ({ ...l })),
  };
}

export class ImageHistoryStack {
  private entries: HistoryEntry[] = [];
  private pointer = -1;
  private readonly maxEntries = 30;

  constructor(initialState: ImageEditState = DEFAULT_EDIT_STATE) {
    this.push('Original Import', initialState);
  }

  public push(label: string, state: ImageEditState): void {
    const trimmed = this.entries.slice(0, this.pointer + 1);
    trimmed.push({
      id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      timestamp: Date.now(),
      state: cloneEditState(state),
    });
    if (trimmed.length > this.maxEntries) {
      trimmed.shift();
    }
    this.entries = trimmed;
    this.pointer = this.entries.length - 1;
  }

  public canUndo(): boolean {
    return this.pointer > 0;
  }

  public canRedo(): boolean {
    return this.pointer < this.entries.length - 1;
  }

  public undo(): ImageEditState | null {
    if (!this.canUndo()) return null;
    this.pointer -= 1;
    return cloneEditState(this.entries[this.pointer].state);
  }

  public redo(): ImageEditState | null {
    if (!this.canRedo()) return null;
    this.pointer += 1;
    return cloneEditState(this.entries[this.pointer].state);
  }

  public getTimeline(): HistoryEntry[] {
    return [...this.entries];
  }

  public getCurrentIndex(): number {
    return this.pointer;
  }
}

export function buildColorMatrix20(s: ImageEditState): number[] {
  const expGain = Math.pow(2, Math.max(-2, Math.min(2, s.exposure)));
  const c = Math.max(0.4, Math.min(2.2, s.contrast + s.clarity * 0.14));
  const pivotShift = (1 - c) * 0.5;
  const satFactor = Math.max(0, 1 + s.saturation * 0.75 + s.vibrance * 0.45);

  const lumR = 0.2126;
  const lumG = 0.7152;
  const lumB = 0.0722;

  const sr = (1 - satFactor) * lumR;
  const sg = (1 - satFactor) * lumG;
  const sb = (1 - satFactor) * lumB;

  const tempShift = Math.max(-0.5, Math.min(0.5, s.temperature));
  const tintShift = Math.max(-0.5, Math.min(0.5, s.tint));

  const rScale = expGain * c * (1 + tempShift * 0.28 + s.whites * 0.08);
  const gScale = expGain * c * (1 + tintShift * 0.22 + s.whites * 0.08);
  const bScale = expGain * c * (1 - tempShift * 0.28 + s.whites * 0.08);

  const tonalOffset =
    pivotShift +
    s.shadows * 0.11 -
    s.highlights * 0.08 +
    s.blacks * 0.07 +
    s.fade * 0.09;

  return [
    Number((rScale * (sr + satFactor)).toFixed(4)),
    Number((rScale * sg).toFixed(4)),
    Number((rScale * sb).toFixed(4)),
    0,
    Number(tonalOffset.toFixed(4)),

    Number((gScale * sr).toFixed(4)),
    Number((gScale * (sg + satFactor)).toFixed(4)),
    Number((gScale * sb).toFixed(4)),
    0,
    Number(tonalOffset.toFixed(4)),

    Number((bScale * sr).toFixed(4)),
    Number((bScale * sg).toFixed(4)),
    Number((bScale * (sb + satFactor)).toFixed(4)),
    0,
    Number(tonalOffset.toFixed(4)),

    0,
    0,
    0,
    1,
    0,
  ];
}

function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const lookup = new Uint8Array(128);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;

  const len = clean.length;
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;

  const outLen = Math.max(0, (len * 3) / 4 - pad);
  const bytes = new Uint8Array(outLen);
  let p = 0;

  for (let i = 0; i < len; i += 4) {
    const c1 = lookup[clean.charCodeAt(i)] || 0;
    const c2 = lookup[clean.charCodeAt(i + 1)] || 0;
    const c3 = lookup[clean.charCodeAt(i + 2)] || 0;
    const c4 = lookup[clean.charCodeAt(i + 3)] || 0;
    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (p < outLen) bytes[p++] = (triple >> 16) & 0xff;
    if (p < outLen) bytes[p++] = (triple >> 8) & 0xff;
    if (p < outLen) bytes[p++] = triple & 0xff;
  }
  return bytes;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b1 >> 2];
    out += chars[((b1 & 3) << 4) | (b2 >> 4)];
    out += i + 1 < bytes.length ? chars[((b2 & 15) << 2) | (b3 >> 6)] : '=';
    out += i + 2 < bytes.length ? chars[b3 & 63] : '=';
  }
  return out;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export async function inspectImageBinaryMetadata(uri: string): Promise<BinaryImageMetadata> {
  const info = await FileSystem.getInfoAsync(uri);
  const sizeBytes = info.exists && !info.isDirectory ? info.size || 0 : 0;
  let width = 0;
  let height = 0;
  let format: BinaryImageMetadata['format'] = 'UNKNOWN';

  try {
    const skData = await Skia.Data.fromURI(uri);
    const skImg = Skia.Image.MakeImageFromEncoded(skData);
    if (skImg) {
      width = skImg.width();
      height = skImg.height();
      const lower = uri.toLowerCase();
      if (lower.endsWith('.png')) format = 'PNG';
      else if (lower.endsWith('.webp')) format = 'WEBP';
      else format = 'JPEG';
    } else {
      const probe = await ImageManipulator.manipulateAsync(uri, [], {
        compress: 1,
        format: ImageManipulator.SaveFormat.PNG,
      });
      width = probe.width;
      height = probe.height;
      const lower = uri.toLowerCase();
      if (lower.endsWith('.png')) format = 'PNG';
      else if (lower.endsWith('.webp')) format = 'WEBP';
      else format = 'JPEG';
    }
  } catch {
    try {
      const b64Head = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
        length: 512,
        position: 0,
      });
      const buf = base64ToUint8Array(b64Head);
      if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        format = 'PNG';
        width = (buf[16] << 24) | (buf[17] << 16) | (buf[18] << 8) | buf[19];
        height = (buf[20] << 24) | (buf[21] << 16) | (buf[22] << 8) | buf[23];
      }
    } catch {}
  }

  const divisor = width > 0 && height > 0 ? gcd(width, height) : 1;
  const aspectLabel = width > 0 && height > 0 ? `${Math.round(width / divisor)}:${Math.round(height / divisor)}` : 'N/A';

  return {
    width,
    height,
    format,
    sizeBytes,
    sizeKb: Number((sizeBytes / 1024).toFixed(1)),
    megapixels: Number(((width * height) / 1_000_000).toFixed(2)),
    aspectLabel,
  };
}

export async function computeImageHistogram(uri: string): Promise<ImageHistogramData> {
  const bins = 32;
  const red = new Array<number>(bins).fill(0);
  const green = new Array<number>(bins).fill(0);
  const blue = new Array<number>(bins).fill(0);
  const luminance = new Array<number>(bins).fill(0);

  let sumLum = 0;
  let samples = 0;

  try {
    const data = await Skia.Data.fromURI(uri);
    const img = Skia.Image.MakeImageFromEncoded(data);
    if (img) {
      const pixels = img.readPixels(0, 0, {
        width: img.width(),
        height: img.height(),
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Unpremul,
      });
      if (pixels) {
        const totalPx = pixels.length / 4;
        const stride = Math.max(1, Math.floor(totalPx / 4096)) * 4;
        for (let i = 0; i < pixels.length; i += stride) {
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          const lum = Math.min(255, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b));

          red[Math.min(bins - 1, r >> 3)] += 1;
          green[Math.min(bins - 1, g >> 3)] += 1;
          blue[Math.min(bins - 1, b >> 3)] += 1;
          luminance[Math.min(bins - 1, lum >> 3)] += 1;

          sumLum += lum;
          samples += 1;
        }
      }
    }
  } catch {
    const thumb = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 96, height: 96 } }],
      { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    const bytes = base64ToUint8Array(thumb.base64 || '');
    for (let i = 24; i + 2 < bytes.length; i += 3) {
      const r = bytes[i];
      const g = bytes[i + 1];
      const b = bytes[i + 2];
      const lum = Math.min(255, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b));

      red[Math.min(bins - 1, r >> 3)] += 1;
      green[Math.min(bins - 1, g >> 3)] += 1;
      blue[Math.min(bins - 1, b >> 3)] += 1;
      luminance[Math.min(bins - 1, lum >> 3)] += 1;

      sumLum += lum;
      samples += 1;
    }
  }

  const normalize = (arr: number[]) => {
    const peak = Math.max(1, ...arr);
    return arr.map((v) => Number((v / peak).toFixed(3)));
  };

  const normLum = normalize(luminance);
  const activeBins = normLum.filter((v) => v > 0.08).length;

  return {
    red: normalize(red),
    green: normalize(green),
    blue: normalize(blue),
    luminance: normLum,
    meanBrightness: samples > 0 ? Math.round(sumLum / samples) : 128,
    dynamicRangeScore: Math.round((activeBins / bins) * 100),
  };
}

export async function computeAutoToneAdjustments(uri: string): Promise<Partial<ImageEditState>> {
  const hist = await computeImageHistogram(uri);
  const targetMean = 126;
  const delta = (targetMean - hist.meanBrightness) / 128;
  const exposure = Number(Math.max(-0.85, Math.min(0.85, delta * 0.75)).toFixed(2));
  const contrast = hist.dynamicRangeScore < 55 ? 1.22 : 1.08;
  const shadows = hist.meanBrightness < 100 ? 0.22 : 0.05;
  const highlights = hist.meanBrightness > 165 ? -0.2 : -0.04;

  return {
    exposure,
    contrast,
    shadows,
    highlights,
    vibrance: 0.16,
    clarity: 0.12,
    presetName: 'AUTO_TONE',
  };
}

function resolveAspectNumeric(ratio: CropAspectRatio): number | null {
  switch (ratio) {
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    case '3:2':
      return 3 / 2;
    case 'DOC_A4':
      return 210 / 297;
    default:
      return null;
  }
}

export async function renderNonDestructivePipeline(
  sourceUri: string,
  state: ImageEditState,
  outputFormat: ExportImageFormat = 'jpeg',
  quality = 0.92,
  bakeColorAndLayers = true
): Promise<{ uri: string; width: number; height: number; sizeKb: number }> {
  const actions: ImageManipulator.Action[] = [];

  const totalAngle = ((state.rotation % 360) + 360) % 360;
  if (totalAngle !== 0) {
    actions.push({ rotate: totalAngle });
  }
  if (state.flipH) {
    actions.push({ flip: ImageManipulator.FlipType.Horizontal });
  }
  if (state.flipV) {
    actions.push({ flip: ImageManipulator.FlipType.Vertical });
  }

  const targetRatio = resolveAspectNumeric(state.aspectRatio);
  if (targetRatio !== null) {
    const meta = await inspectImageBinaryMetadata(sourceUri);
    const srcW = totalAngle === 90 || totalAngle === 270 ? meta.height : meta.width;
    const srcH = totalAngle === 90 || totalAngle === 270 ? meta.width : meta.height;
    if (srcW > 0 && srcH > 0) {
      const currentRatio = srcW / srcH;
      if (Math.abs(currentRatio - targetRatio) > 0.02) {
        let cropW = srcW;
        let cropH = srcH;
        if (currentRatio > targetRatio) {
          cropW = Math.round(srcH * targetRatio);
        } else {
          cropH = Math.round(srcW / targetRatio);
        }
        const originX = Math.max(0, Math.floor((srcW - cropW) / 2));
        const originY = Math.max(0, Math.floor((srcH - cropH) / 2));
        actions.push({
          crop: { originX, originY, width: cropW, height: cropH },
        });
      }
    }
  }

  const saveFormat =
    outputFormat === 'png'
      ? ImageManipulator.SaveFormat.PNG
      : outputFormat === 'webp'
      ? ImageManipulator.SaveFormat.WEBP
      : ImageManipulator.SaveFormat.JPEG;

  const rendered = await ImageManipulator.manipulateAsync(sourceUri, actions, {
    compress: quality,
    format: saveFormat,
  });

  let finalUri = rendered.uri;
  if (bakeColorAndLayers) {
    try {
      const skData = await Skia.Data.fromURI(rendered.uri);
      const skImg = Skia.Image.MakeImageFromEncoded(skData);
      const surface = skImg ? Skia.Surface.MakeOffscreen(rendered.width, rendered.height) : null;
      if (skImg && surface) {
        const canvas = surface.getCanvas();
        if (state.backdropColor && state.backdropColor !== 'TRANSPARENT') {
          const bgPaint = Skia.Paint();
          bgPaint.setColor(Skia.Color(state.backdropColor));
          canvas.drawRect(Skia.XYWHRect(0, 0, rendered.width, rendered.height), bgPaint);
        }

        const gradePaint = Skia.Paint();
        const matrix = buildColorMatrix20(state);
        gradePaint.setColorFilter(Skia.ColorFilter.MakeMatrix(matrix));
        canvas.drawImageRect(
          skImg,
          Skia.XYWHRect(0, 0, skImg.width(), skImg.height()),
          Skia.XYWHRect(0, 0, rendered.width, rendered.height),
          gradePaint
        );

        if (state.vignette > 0.02) {
          const vigPaint = Skia.Paint();
          vigPaint.setStyle(1);
          vigPaint.setStrokeWidth(Math.round(state.vignette * Math.min(rendered.width, rendered.height) * 0.14));
          vigPaint.setColor(Skia.Color('#000000'));
          vigPaint.setAlphaf(Math.min(0.85, state.vignette));
          canvas.drawRect(Skia.XYWHRect(0, 0, rendered.width, rendered.height), vigPaint);
        }

        if (state.grain > 0.02) {
          const grainPaint = Skia.Paint();
          grainPaint.setColor(Skia.Color('#FFFFFF'));
          grainPaint.setAlphaf(Math.min(0.18, state.grain * 0.22));
          const step = Math.max(4, Math.floor(Math.min(rendered.width, rendered.height) / 160));
          for (let gx = 0; gx < rendered.width; gx += step * 2) {
            for (let gy = 0; gy < rendered.height; gy += step * 2) {
              if ((gx * 37 + gy * 17) % 11 < 3) {
                canvas.drawRect(Skia.XYWHRect(gx, gy, 1.5, 1.5), grainPaint);
              }
            }
          }
        }

        if (state.layers.length > 0) {
          const fontMgr = Skia.FontMgr.System();
          const scannedAssets = await scanVortexAssets().catch(() => null);
          for (const lyr of state.layers) {
            let typeface: ReturnType<typeof Skia.Typeface.MakeFreeTypeFaceFromData> | null = null;
            const customUri = scannedAssets?.fonts?.[lyr.fontFamily];
            if (customUri) {
              try {
                const fontData = await Skia.Data.fromURI(customUri);
                typeface = Skia.Typeface.MakeFreeTypeFaceFromData(fontData);
              } catch {}
            }
            if (!typeface) {
              typeface =
                fontMgr.matchFamilyStyle(lyr.fontFamily || 'sans-serif', { weight: 700, width: 5, slant: 0 }) ||
                fontMgr.matchFamilyStyle('sans-serif', { weight: 700, width: 5, slant: 0 });
            }
            const scaledSize = Math.max(14, (lyr.fontSize / 290) * rendered.height);
            const skFont = typeface ? Skia.Font(typeface, scaledSize) : Skia.Font(undefined, scaledSize);
            const x = (lyr.xPercent / 100) * rendered.width;
            const y = (lyr.yPercent / 100) * rendered.height;
            const measured = skFont.measureText?.(lyr.text);
            const textW = measured?.width ?? lyr.text.length * scaledSize * 0.55;
            const textPaint = Skia.Paint();
            textPaint.setColor(Skia.Color(lyr.color || '#38BDF8'));
            textPaint.setAlphaf(lyr.opacity ?? 0.95);
            canvas.save();
            if (lyr.rotationDeg) {
              canvas.rotate(lyr.rotationDeg, x, y);
            }
            canvas.drawText(lyr.text, x - textW / 2, y, textPaint, skFont);
            canvas.restore();
          }
        }

        surface.flush();
        const snap = surface.makeImageSnapshot();
        const skFmt =
          outputFormat === 'png'
            ? ImageFormat.PNG
            : outputFormat === 'webp'
            ? ImageFormat.WEBP
            : ImageFormat.JPEG;
        const encoded = snap.encodeToBytes(skFmt, Math.round(quality * 100));
        const rawBytes =
          encoded instanceof Uint8Array
            ? encoded
            : new Uint8Array((encoded as any).buffer, (encoded as any).byteOffset || 0, (encoded as any).byteLength);
        const ext = outputFormat === 'png' ? 'png' : outputFormat === 'webp' ? 'webp' : 'jpg';
        const outDir = `${FileSystem.documentDirectory}Vortex/studio/rendered/`;
        await FileSystem.makeDirectoryAsync(outDir, { intermediates: true }).catch(() => {});
        finalUri = `${outDir}render_${Date.now()}.${ext}`;
        await FileSystem.writeAsStringAsync(finalUri, uint8ToBase64(rawBytes), {
          encoding: FileSystem.EncodingType.Base64,
        });
      }
    } catch {}
  }

  const fileInfo = await FileSystem.getInfoAsync(finalUri);
  const bytes = fileInfo.exists && !fileInfo.isDirectory ? fileInfo.size || 0 : 0;

  return {
    uri: finalUri,
    width: rendered.width,
    height: rendered.height,
    sizeKb: Number((bytes / 1024).toFixed(1)),
  };
}

export async function compressToTargetKb(
  uri: string,
  targetKb: number,
  format: 'jpeg' | 'webp' = 'jpeg'
): Promise<{ uri: string; sizeKb: number; width: number; height: number }> {
  const targetBytes = Math.max(12, targetKb) * 1024;
  const saveFormat =
    format === 'webp' ? ImageManipulator.SaveFormat.WEBP : ImageManipulator.SaveFormat.JPEG;

  const initialMeta = await inspectImageBinaryMetadata(uri);
  let scaleWidth = initialMeta.width > 0 ? Math.min(2048, initialMeta.width) : 1600;
  let lowQ = 0.1;
  let highQ = 0.96;
  let bestResult = {
    uri,
    sizeKb: initialMeta.sizeKb,
    width: initialMeta.width,
    height: initialMeta.height,
  };
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let iteration = 0; iteration < 7; iteration++) {
    const midQ = Number(((lowQ + highQ) / 2).toFixed(3));
    const manipulated = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: scaleWidth } }],
      { compress: midQ, format: saveFormat }
    );
    const info = await FileSystem.getInfoAsync(manipulated.uri);
    const bytes = info.exists && !info.isDirectory ? info.size || 0 : 0;
    const diff = Math.abs(bytes - targetBytes);

    if (diff < bestDiff) {
      bestDiff = diff;
      bestResult = {
        uri: manipulated.uri,
        sizeKb: Number((bytes / 1024).toFixed(1)),
        width: manipulated.width,
        height: manipulated.height,
      };
    }

    if (diff <= targetBytes * 0.05) {
      break;
    }

    if (bytes > targetBytes) {
      highQ = midQ;
      if (midQ <= 0.2 && scaleWidth > 360) {
        scaleWidth = Math.round(scaleWidth * 0.72);
        lowQ = 0.22;
        highQ = 0.9;
      }
    } else {
      lowQ = midQ;
    }
  }

  return bestResult;
}

export async function runBatchImageCompression(
  items: BatchCompressionItem[],
  onProgress: (updated: BatchCompressionItem[]) => void
): Promise<BatchCompressionItem[]> {
  const working = items.map((it) => ({ ...it }));
  for (let i = 0; i < working.length; i++) {
    working[i].status = 'PROCESSING';
    onProgress([...working]);
    try {
      const res = await compressToTargetKb(working[i].sourceUri, working[i].targetKb, 'jpeg');
      working[i].status = 'DONE';
      working[i].outputUri = res.uri;
      working[i].finalKb = res.sizeKb;
    } catch (e: any) {
      working[i].status = 'FAILED';
      working[i].error = e?.message || 'Batch compression failed';
    }
    onProgress([...working]);
  }
  return working;
}

let modnetSession: any = null;

async function releaseModnetSession(): Promise<void> {
  if (modnetSession) {
    try {
      await modnetSession.release?.();
    } catch {}
    modnetSession = null;
  }
}

memoryGovernor.registerReleaser('ONNX_MODNET', releaseModnetSession);

export interface CutoutSegmentationResult {
  uri: string;
  foregroundCoveragePct: number;
  inferenceMs: number;
}

export async function removeBackgroundModnet(
  imageUri: string,
  featherThreshold = 0.45,
  backdropColor = 'TRANSPARENT'
): Promise<CutoutSegmentationResult> {
  const assets = await scanVortexAssets();
  if (!assets.visionModelPath) {
    throw new Error('MODNET_ONNX_MISSING_IN_VORTEX_VISION');
  }

  const slotGranted = await memoryGovernor.acquireSlot('ONNX_MODNET');
  if (!slotGranted) {
    throw new Error('LOW_RAM_GUARD_BLOCKED_MODNET');
  }

  const t0 = Date.now();
  const normalized = await ImageManipulator.manipulateAsync(
    imageUri,
    [{ resize: { width: 512, height: 512 } }],
    { compress: 1, format: ImageManipulator.SaveFormat.PNG }
  );

  const ort = require('onnxruntime-react-native');
  if (!modnetSession) {
    modnetSession = await ort.InferenceSession.create(assets.visionModelPath);
  }

  const data = await Skia.Data.fromURI(normalized.uri);
  const skImage = Skia.Image.MakeImageFromEncoded(data);
  if (!skImage) {
    throw new Error('SKIA_IMAGE_DECODE_FAILED');
  }

  const pixels = skImage.readPixels(0, 0, {
    width: 512,
    height: 512,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });

  if (!pixels) {
    throw new Error('SKIA_READ_PIXELS_FAILED');
  }

  const pixelCount = 512 * 512;
  const chwTensor = new Float32Array(pixelCount * 3);

  for (let p = 0; p < pixelCount; p++) {
    const i = p * 4;
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];

    chwTensor[p] = (r / 127.5) - 1.0;
    chwTensor[pixelCount + p] = (g / 127.5) - 1.0;
    chwTensor[pixelCount * 2 + p] = (b / 127.5) - 1.0;
  }

  const inputName = modnetSession.inputNames?.[0] || 'input';
  const outputs = await modnetSession.run({
    [inputName]: new ort.Tensor('float32', chwTensor, [1, 3, 512, 512]),
  });

  const outputKey = modnetSession.outputNames?.[0] || Object.keys(outputs)[0];
  const alphaMask: Float32Array = outputs[outputKey].data;

  let bgHexR = 0;
  let bgHexG = 0;
  let bgHexB = 0;
  let hasBackdrop = false;
  if (backdropColor && backdropColor !== 'TRANSPARENT' && backdropColor.startsWith('#')) {
    hasBackdrop = true;
    bgHexR = parseInt(backdropColor.slice(1, 3), 16) || 0;
    bgHexG = parseInt(backdropColor.slice(3, 5), 16) || 0;
    bgHexB = parseInt(backdropColor.slice(5, 7), 16) || 0;
  }

  let foregroundPixels = 0;
  const checkLen = Math.min(pixelCount, alphaMask.length);

  for (let i = 0; i < checkLen; i++) {
    const rawAlpha = alphaMask[i];
    const clamped = Math.max(0, Math.min(1, rawAlpha));
        const alphaVal = clamped >= featherThreshold ? clamped : 0;
    if (alphaVal > 0) {
      foregroundPixels += 1;
    }

    const pxIdx = i * 4;
    const finalAlpha = Math.round(alphaVal * 255);
    pixels[pxIdx + 3] = finalAlpha;

    if (hasBackdrop && finalAlpha < 255) {
      const inv = 1 - alphaVal;
      pixels[pxIdx] = Math.round(pixels[pxIdx] * alphaVal + bgHexR * inv);
      pixels[pxIdx + 1] = Math.round(pixels[pxIdx + 1] * alphaVal + bgHexG * inv);
      pixels[pxIdx + 2] = Math.round(pixels[pxIdx + 2] * alphaVal + bgHexB * inv);
    }
  }

  memoryGovernor.touchSlot('ONNX_MODNET');

  const skData = Skia.Data.fromBytes(pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
  const finalSkImage = Skia.Image.MakeImage({
    width: 512,
    height: 512,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  }, skData, 512 * 4);

  if (!finalSkImage) {
    throw new Error('SKIA_MAKE_IMAGE_FAILED');
  }

  const pngBytes = finalSkImage.encodeToBytes(ImageFormat.PNG, 100);
  const studioDir = `${FileSystem.documentDirectory}Vortex/studio/cutouts/`;
  await FileSystem.makeDirectoryAsync(studioDir, { intermediates: true }).catch(() => {});
  const outUri = `${studioDir}cutout_${Date.now()}.png`;

  const rawPng =
    pngBytes instanceof Uint8Array
      ? pngBytes
      : new Uint8Array((pngBytes as any).buffer, (pngBytes as any).byteOffset || 0, (pngBytes as any).byteLength);
  const b64Png = uint8ToBase64(rawPng);
  await FileSystem.writeAsStringAsync(outUri, b64Png, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return {
    uri: outUri,
    foregroundCoveragePct: Number(((foregroundPixels / Math.max(1, checkLen)) * 100).toFixed(1)),
    inferenceMs: Date.now() - t0,
  };
}

export interface GenerativeImageRequest {
  prompt: string;
  negativePrompt?: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3';
  stylePreset: 'PHOTOREAL' | 'CYBERPUNK' | 'ANIME_STUDIO' | 'OLED_MINIMAL' | '3D_RENDER';
  seed?: number;
}

const STYLE_SUFFIXES: Record<GenerativeImageRequest['stylePreset'], string> = {
  PHOTOREAL: '8k raw photography, sharp focus, natural studio rim lighting, realistic textures',
  CYBERPUNK: 'futuristic neon cyberpunk, pitch black shadows, cyan and violet rim light, volumetric fog',
  ANIME_STUDIO: 'high detail modern anime key visual, crisp linework, dramatic lighting, vibrant depth',
  OLED_MINIMAL: 'ultra clean pure black #000000 background, glowing glassmorphism accent, minimalist product shot',
  '3D_RENDER': 'octane 3d render, subsurface scattering, raytraced reflections, dark studio backdrop',
};

function resolveGenDimensions(ratio: GenerativeImageRequest['aspectRatio']): { width: number; height: number } {
  switch (ratio) {
    case '16:9':
      return { width: 1024, height: 576 };
    case '9:16':
      return { width: 576, height: 1024 };
    case '4:3':
      return { width: 896, height: 672 };
    default:
      return { width: 768, height: 768 };
  }
}

export async function generatePollinationsImage(
  req: GenerativeImageRequest | string,
  overrideWidth?: number,
  overrideHeight?: number
): Promise<{ uri: string; seedUsed: number; resolvedPrompt: string }> {
  const normalizedReq: GenerativeImageRequest =
    typeof req === 'string'
      ? { prompt: req, aspectRatio: '1:1', stylePreset: 'OLED_MINIMAL' }
      : req;

  const dims = resolveGenDimensions(normalizedReq.aspectRatio);
  const width = overrideWidth || dims.width;
  const height = overrideHeight || dims.height;
  const seedUsed = normalizedReq.seed ?? Math.floor(100000 + Math.random() * 899999);
  const styleTail = STYLE_SUFFIXES[normalizedReq.stylePreset] || '';
  const negTail = normalizedReq.negativePrompt ? `, avoid: ${normalizedReq.negativePrompt}` : '';
  const resolvedPrompt = `${normalizedReq.prompt.trim()}, ${styleTail}${negTail}`;

  const encoded = encodeURIComponent(resolvedPrompt);
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=${width}&height=${height}&seed=${seedUsed}&nologo=true&enhance=true`;

  const genDir = `${FileSystem.documentDirectory}Vortex/studio/generated/`;
  await FileSystem.makeDirectoryAsync(genDir, { intermediates: true }).catch(() => {});
  const targetUri = `${genDir}vortex_gen_${seedUsed}_${Date.now()}.jpg`;

  const dl = await FileSystem.downloadAsync(url, targetUri);
  if (dl.status < 200 || dl.status >= 300) {
    throw new Error(`GENERATION_HTTP_${dl.status}`);
  }

  return {
    uri: dl.uri,
    seedUsed,
    resolvedPrompt,
  };
}

export async function saveStudioExportWithRecipe(
  imageUri: string,
  state: ImageEditState,
  customName?: string
): Promise<{ exportUri: string; recipeUri: string }> {
  const exportDir = `${FileSystem.documentDirectory}Vortex/studio/exports/`;
  await FileSystem.makeDirectoryAsync(exportDir, { intermediates: true }).catch(() => {});

  const extMatch = imageUri.match(/\.(png|webp|jpg|jpeg)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const baseName = (customName || `vortex_edit_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  const exportUri = `${exportDir}${baseName}.${ext}`;
  const recipeUri = `${exportDir}${baseName}.vortexedit.json`;

  await FileSystem.copyAsync({ from: imageUri, to: exportUri });
  await FileSystem.writeAsStringAsync(
    recipeUri,
    JSON.stringify(
      {
        version: '5.0',
        exportedAt: new Date().toISOString(),
        imageFile: `${baseName}.jpg`,
        editState: state,
      },
      null,
      2
    )
  );

  return { exportUri, recipeUri };
}
